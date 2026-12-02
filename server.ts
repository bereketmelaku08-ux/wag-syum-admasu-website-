import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';

dotenv.config();

interface ApkRecord {
  id: string;
  appName: string;
  originalFileName: string;
  storedFileName: string;
  version: string;
  description: string;
  sizeBytes: number;
  uploadedAt: string;
  published: boolean;
  publishedAt: string | null;
  downloadCount: number;
}

interface PublicApkRecord {
  id: string;
  appName: string;
  originalFileName: string;
  version: string;
  description: string;
  sizeBytes: number;
  uploadedAt: string;
  published: boolean;
  publishedAt: string | null;
  downloadCount: number;
}

interface AuthenticatedRequest extends Request {
  adminUser?: string;
}

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), 'storage');
const UPLOADS_DIR = path.resolve(DATA_DIR, 'apks');
const METADATA_FILE = path.resolve(DATA_DIR, 'apps.json');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });
if (!fs.existsSync(METADATA_FILE)) {
  fs.writeFileSync(METADATA_FILE, JSON.stringify([], null, 2), 'utf-8');
}

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const ADMIN_USERNAME = (process.env.ADMIN_USERNAME || 'BEREKET').trim();
const DEFAULT_SALT = 'wagsiyum_school_admin_v1';
const DEFAULT_SCRYPT_HASH_HEX =
  '27ec2c7199b671830a5e7da6add677738c6f9440776ae3dbc5fa647a6285ef21d8d81acc42384f6f8a3203e4e71ce49e15d732713b283e7c0e7916bb4ea85d9a';

const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function checkLoginRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 20) {
    return false;
  }
  entry.count += 1;
  return true;
}

function resetLoginRateLimit(ip: string): void {
  loginAttempts.delete(ip);
}

function verifyAdminCredentials(username: string, password: string): boolean {
  const expectedUserBuf = Buffer.from(ADMIN_USERNAME, 'utf-8');
  const suppliedUserBuf = Buffer.from(username.trim(), 'utf-8');
  if (expectedUserBuf.length !== suppliedUserBuf.length) {
    return false;
  }
  const userMatches = crypto.timingSafeEqual(expectedUserBuf, suppliedUserBuf);

  const envPassword = process.env.ADMIN_PASSWORD;
  let passwordMatches = false;

  if (envPassword && envPassword.length > 0) {
    const expectedDigest = crypto.createHash('sha256').update(envPassword, 'utf-8').digest();
    const suppliedDigest = crypto.createHash('sha256').update(password, 'utf-8').digest();
    passwordMatches = crypto.timingSafeEqual(expectedDigest, suppliedDigest);
  } else {
    const derived = crypto.scryptSync(password, DEFAULT_SALT, 64);
    const expected = Buffer.from(DEFAULT_SCRYPT_HASH_HEX, 'hex');
    if (derived.length === expected.length) {
      passwordMatches = crypto.timingSafeEqual(derived, expected);
    }
  }

  return userMatches && passwordMatches;
}

function createSessionToken(username: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: username,
      exp: Date.now() + 1000 * 60 * 60 * 12,
    }),
    'utf-8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf-8');
  const expectedBuf = Buffer.from(expectedSig, 'utf-8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as {
      sub?: string;
      exp?: number;
    };
    if (!decoded.sub || typeof decoded.exp !== 'number' || Date.now() > decoded.exp) {
      return null;
    }
    return decoded.sub;
  } catch {
    return null;
  }
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'የአድሚን ፍቃድ ያስፈልጋል።' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const user = verifySessionToken(token);
  if (!user) {
    res.status(401).json({ error: 'የመግቢያ ጊዜው አልፏል። እባክዎ እንደገና ይግቡ።' });
    return;
  }
  req.adminUser = user;
  next();
}

function readApps(): ApkRecord[] {
  try {
    const raw = fs.readFileSync(METADATA_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed;
  } catch {
    return [];
  }
}

function writeApps(apps: ApkRecord[]): void {
  const tmpFile = `${METADATA_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(apps, null, 2), 'utf-8');
  fs.renameSync(tmpFile, METADATA_FILE);
}

function toPublicRecord(app: ApkRecord): PublicApkRecord {
  return {
    id: app.id,
    appName: app.appName,
    originalFileName: app.originalFileName,
    version: app.version,
    description: app.description,
    sizeBytes: app.sizeBytes,
    uploadedAt: app.uploadedAt,
    published: app.published,
    publishedAt: app.publishedAt,
    downloadCount: app.downloadCount,
  };
}

function sanitizeFileName(rawName: string): string {
  const base = path.basename(rawName).replace(/[\r\n\0<>:"/\\|?*]+/g, '_').trim();
  if (!base) return 'application.apk';
  return base.toLowerCase().endsWith('.apk') ? base : `${base}.apk`;
}

function resolveConfinedApkPath(storedFileName: string): string | null {
  const cleanName = path.basename(storedFileName);
  const resolved = path.resolve(UPLOADS_DIR, cleanName);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (_req, _file, cb) => {
    cb(null, `${crypto.randomUUID()}.apk`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 250 * 1024 * 1024, // 250 MB max APK
  },
  fileFilter: (_req, file, cb) => {
    const lowerName = file.originalname.toLowerCase();
    if (!lowerName.endsWith('.apk')) {
      cb(new Error('እባክዎ ትክክለኛ የ .apk ፋይል ብቻ ይምረጡ።'));
      return;
    }
    cb(null, true);
  },
});

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  app.use('/api', (req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  app.use('/api/admin/login', express.json({ limit: '16kb' }));

  app.post('/api/admin/login', (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    if (!checkLoginRateLimit(clientIp)) {
      res.status(429).json({
        error: 'ብዙ ጊዜ የተሳሳተ ሙከራ አድርገዋል። እባክዎ ትንሽ ቆይተው ይሞክሩ።',
      });
      return;
    }

    const body = req.body as { username?: unknown; password?: unknown } | undefined;
    const username = typeof body?.username === 'string' ? body.username : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!username || !password || !verifyAdminCredentials(username, password)) {
      res.status(401).json({ error: 'ዩዘርኔም ወይም ፓስዎርድ ትክክል አይደለም።' });
      return;
    }

    resetLoginRateLimit(clientIp);
    const token = createSessionToken(ADMIN_USERNAME);
    res.json({ token, username: ADMIN_USERNAME });
  });

  app.get('/api/admin/verify', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    res.json({ valid: true, username: req.adminUser });
  });

  // Public list of published APKs (no login required)
  app.get('/api/apps', (_req: Request, res: Response) => {
    const apps = readApps()
      .filter((item) => item.published)
      .sort((a, b) => {
        const tA = new Date(a.publishedAt || a.uploadedAt).getTime();
        const tB = new Date(b.publishedAt || b.uploadedAt).getTime();
        return tB - tA;
      })
      .map(toPublicRecord);
    res.json({ apps });
  });

  // Admin list of all APKs (drafts + published)
  app.get('/api/admin/apps', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    const apps = readApps()
      .sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime())
      .map(toPublicRecord);
    res.json({ apps });
  });

  // Step 1 of Admin workflow: Upload APK file (stages as unpublished draft)
  app.post(
    '/api/admin/upload',
    requireAdmin,
    (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      upload.single('apk')(req, res, (err: unknown) => {
        if (err) {
          const message =
            err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
              ? 'የፋይሉ መጠን ከ250 MB በላይ መሆን የለበትም።'
              : err instanceof Error
                ? err.message
                : 'ፋይሉን መጫን አልተቻለም።';
          res.status(400).json({ error: message });
          return;
        }
        next();
      });
    },
    (req: AuthenticatedRequest, res: Response) => {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'እባክዎ የኤፒኬ (APK) ፋይል ይምረጡ።' });
        return;
      }

      const safeOriginal = sanitizeFileName(file.originalname);
      const rawAppName = typeof req.body?.appName === 'string' ? req.body.appName.trim() : '';
      const rawVersion = typeof req.body?.version === 'string' ? req.body.version.trim() : '';
      const rawDescription = typeof req.body?.description === 'string' ? req.body.description.trim() : '';

      const fallbackName = safeOriginal.replace(/\.apk$/i, '');
      const appName = (rawAppName || fallbackName).slice(0, 80);
      const version = (rawVersion || '1.0').slice(0, 32);
      const description = rawDescription.slice(0, 300);

      const newRecord: ApkRecord = {
        id: crypto.randomUUID(),
        appName,
        originalFileName: safeOriginal,
        storedFileName: file.filename,
        version,
        description,
        sizeBytes: file.size,
        uploadedAt: new Date().toISOString(),
        published: false,
        publishedAt: null,
        downloadCount: 0,
      };

      const apps = readApps();
      apps.push(newRecord);
      writeApps(apps);

      res.status(201).json({ app: toPublicRecord(newRecord) });
    }
  );

  // Step 2 of Admin workflow: "ልቀቅ" (Publish staged APK so students can download)
  app.post('/api/admin/apps/:id/publish', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const id = req.params.id;
    const apps = readApps();
    const index = apps.findIndex((item) => item.id === id);
    if (index === -1) {
      res.status(404).json({ error: 'አፕሊኬሽኑ አልተገኘም።' });
      return;
    }

    apps[index] = {
      ...apps[index],
      published: true,
      publishedAt: new Date().toISOString(),
    };
    writeApps(apps);
    res.json({ app: toPublicRecord(apps[index]) });
  });

  app.post('/api/admin/apps/:id/unpublish', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const id = req.params.id;
    const apps = readApps();
    const index = apps.findIndex((item) => item.id === id);
    if (index === -1) {
      res.status(404).json({ error: 'አፕሊኬሽኑ አልተገኘም።' });
      return;
    }

    apps[index] = {
      ...apps[index],
      published: false,
    };
    writeApps(apps);
    res.json({ app: toPublicRecord(apps[index]) });
  });

  app.delete('/api/admin/apps/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const id = req.params.id;
    const apps = readApps();
    const index = apps.findIndex((item) => item.id === id);
    if (index === -1) {
      res.status(404).json({ error: 'አፕሊኬሽኑ አልተገኘም።' });
      return;
    }

    const [removed] = apps.splice(index, 1);
    writeApps(apps);

    const filePath = resolveConfinedApkPath(removed.storedFileName);
    if (filePath && fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }

    res.json({ deletedId: id });
  });

  // Public APK download endpoint
  app.get('/api/apps/:id/download', (req: Request, res: Response) => {
    const id = req.params.id;
    const apps = readApps();
    const index = apps.findIndex((item) => item.id === id && item.published);
    if (index === -1) {
      res.status(404).json({ error: 'የተጠየቀው አፕሊኬሽን አልተገኘም።' });
      return;
    }

    const target = apps[index];
    const filePath = resolveConfinedApkPath(target.storedFileName);
    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'የኤፒኬ ፋይሉ አልተገኘም።' });
      return;
    }

    apps[index] = {
      ...target,
      downloadCount: target.downloadCount + 1,
    };
    writeApps(apps);

    const safeDownloadName = sanitizeFileName(target.originalFileName);
    const encodedName = encodeURIComponent(safeDownloadName);

    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${safeDownloadName.replace(/"/g, '')}"; filename*=UTF-8''${encodedName}`
    );
    res.setHeader('Content-Length', String(fs.statSync(filePath).size));

    const stream = fs.createReadStream(filePath);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.status(500).json({ error: 'ፋይሉን ማውረድ አልተቻለም።' });
      }
    });
    stream.pipe(res);
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
