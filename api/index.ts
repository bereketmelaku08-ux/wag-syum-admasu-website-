import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';

export interface ApkRecord {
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

export interface PublicApkRecord {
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

const rawSupabaseUrl = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
const rawSupabaseKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const isValidSupabaseUrl = /^https?:\/\/.+/.test(rawSupabaseUrl);
const isValidSupabaseKey = rawSupabaseKey.length > 20 && !rawSupabaseKey.startsWith('MY_');
const SUPABASE_URL = isValidSupabaseUrl ? rawSupabaseUrl : '';
const SUPABASE_SERVICE_ROLE_KEY = isValidSupabaseKey ? rawSupabaseKey : '';
const SUPABASE_BUCKET = (process.env.SUPABASE_BUCKET || 'apks').trim() || 'apks';
const USE_SUPABASE = Boolean(SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY);

const ADMIN_USERNAME = (process.env.SCHOOL_ADMIN_USERNAME || 'BEREKET').trim();
const DEFAULT_SALT = 'wagsiyum_school_admin_v1';
const DEFAULT_SCRYPT_HASH_HEX =
  '27ec2c7199b671830a5e7da6add677738c6f9440776ae3dbc5fa647a6285ef21d8d81acc42384f6f8a3203e4e71ce49e15d732713b283e7c0e7916bb4ea85d9a';

// Deterministic across serverless instances when SUPABASE_SERVICE_ROLE_KEY or SESSION_SECRET is set
const FALLBACK_DEV_SECRET = crypto.randomBytes(32).toString('hex');
function getSessionSecret(): string {
  const envSecret = (process.env.SESSION_SECRET || '').trim();
  if (envSecret.length > 0 && !envSecret.startsWith('MY_')) {
    return envSecret;
  }
  if (SUPABASE_SERVICE_ROLE_KEY) {
    return crypto
      .createHmac('sha256', SUPABASE_SERVICE_ROLE_KEY)
      .update('wagsiyum-admin-session-key-v1')
      .digest('hex');
  }
  return FALLBACK_DEV_SECRET;
}

const DATA_DIR = path.resolve(process.cwd(), 'storage');
const UPLOADS_DIR = path.resolve(DATA_DIR, 'apks');
const METADATA_FILE = path.resolve(DATA_DIR, 'apps.json');
const SUPABASE_CATALOG_PATH = '_metadata/apps.json';

function ensureLocalStorageReady(): void {
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
  if (!fs.existsSync(METADATA_FILE)) {
    fs.writeFileSync(METADATA_FILE, JSON.stringify([], null, 2), 'utf-8');
  }
}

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

  const envPassword = process.env.SCHOOL_ADMIN_PASSWORD;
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
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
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

// --- Supabase Storage helpers ---
function supabaseHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    apikey: SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
    ...extra,
  };
}

let bucketVerified = false;

async function ensureSupabaseBucket(): Promise<void> {
  if (bucketVerified) return;
  const checkRes = await fetch(`${SUPABASE_URL}/storage/v1/bucket/${encodeURIComponent(SUPABASE_BUCKET)}`, {
    method: 'GET',
    headers: supabaseHeaders(),
  });
  if (checkRes.ok) {
    bucketVerified = true;
    return;
  }
  const createRes = await fetch(`${SUPABASE_URL}/storage/v1/bucket`, {
    method: 'POST',
    headers: supabaseHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      id: SUPABASE_BUCKET,
      name: SUPABASE_BUCKET,
      public: false,
    }),
  });
  if (!createRes.ok) {
    const text = await createRes.text();
    // Ignore "already exists" race condition
    if (!text.toLowerCase().includes('already exists')) {
      throw new Error(`Supabase bucket error (${createRes.status}): ${text}`);
    }
  }
  bucketVerified = true;
}

async function readApps(): Promise<ApkRecord[]> {
  if (!USE_SUPABASE) {
    ensureLocalStorageReady();
    try {
      const raw = fs.readFileSync(METADATA_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  await ensureSupabaseBucket();
  const res = await fetch(
    `${SUPABASE_URL}/storage/v1/object/${encodeURIComponent(SUPABASE_BUCKET)}/${SUPABASE_CATALOG_PATH}?t=${Date.now()}`,
    {
      method: 'GET',
      headers: supabaseHeaders(),
    }
  );
  if (res.status === 404 || res.status === 400) {
    return [];
  }
  if (!res.ok) {
    throw new Error(`Supabase catalog read failed (${res.status})`);
  }
  const parsed = await res.json();
  return Array.isArray(parsed) ? (parsed as ApkRecord[]) : [];
}

async function writeApps(apps: ApkRecord[]): Promise<void> {
  if (!USE_SUPABASE) {
    ensureLocalStorageReady();
    const tmpFile = `${METADATA_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(apps, null, 2), 'utf-8');
    fs.renameSync(tmpFile, METADATA_FILE);
    return;
  }

  await ensureSupabaseBucket();
  const res = await fetch(
    `${SUPABASE_URL}/storage/v1/object/${encodeURIComponent(SUPABASE_BUCKET)}/${SUPABASE_CATALOG_PATH}`,
    {
      method: 'POST',
      headers: supabaseHeaders({
        'Content-Type': 'application/json',
        'x-upsert': 'true',
      }),
      body: JSON.stringify(apps, null, 2),
    }
  );
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase catalog write failed (${res.status}): ${text}`);
  }
}

async function createSupabaseSignedUploadUrl(storedFileName: string): Promise<string> {
  await ensureSupabaseBucket();
  const res = await fetch(
    `${SUPABASE_URL}/storage/v1/object/upload/sign/${encodeURIComponent(SUPABASE_BUCKET)}/${encodeURIComponent(storedFileName)}`,
    {
      method: 'POST',
      headers: supabaseHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({}),
    }
  );
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase signed upload URL failed (${res.status}): ${text}`);
  }
  const data = (await res.json()) as { url?: string };
  if (!data.url) {
    throw new Error('Supabase did not return a signed upload URL');
  }
  return data.url.startsWith('http') ? data.url : `${SUPABASE_URL}/storage/v1${data.url}`;
}

async function createSupabaseSignedDownloadUrl(
  storedFileName: string,
  downloadFileName: string
): Promise<string> {
  await ensureSupabaseBucket();
  const res = await fetch(
    `${SUPABASE_URL}/storage/v1/object/sign/${encodeURIComponent(SUPABASE_BUCKET)}/${encodeURIComponent(storedFileName)}`,
    {
      method: 'POST',
      headers: supabaseHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ expiresIn: 3600 }),
    }
  );
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase signed download URL failed (${res.status}): ${text}`);
  }
  const data = (await res.json()) as { signedURL?: string };
  if (!data.signedURL) {
    throw new Error('Supabase did not return a signed download URL');
  }
  const fullUrl = data.signedURL.startsWith('http')
    ? data.signedURL
    : `${SUPABASE_URL}/storage/v1${data.signedURL}`;
  const sep = fullUrl.includes('?') ? '&' : '?';
  return `${fullUrl}${sep}download=${encodeURIComponent(downloadFileName)}`;
}

async function deleteSupabaseObject(storedFileName: string): Promise<void> {
  await ensureSupabaseBucket();
  await fetch(
    `${SUPABASE_URL}/storage/v1/object/${encodeURIComponent(SUPABASE_BUCKET)}/${encodeURIComponent(storedFileName)}`,
    {
      method: 'DELETE',
      headers: supabaseHeaders(),
    }
  );
}

// Local disk multer (only invoked when !USE_SUPABASE)
const localMulterStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    ensureLocalStorageReady();
    cb(null, UPLOADS_DIR);
  },
  filename: (_req, _file, cb) => {
    cb(null, `${crypto.randomUUID()}.apk`);
  },
});

const upload = multer({
  storage: localMulterStorage,
  limits: {
    fileSize: 250 * 1024 * 1024,
  },
  fileFilter: (_req, file, cb) => {
    if (!file.originalname.toLowerCase().endsWith('.apk')) {
      cb(new Error('እባክዎ ትክክለኛ የ .apk ፋይል ብቻ ይምረጡ።'));
      return;
    }
    cb(null, true);
  },
});

const app = express();
app.set('trust proxy', 1);

app.use('/api', (_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  next();
});

const jsonParser = express.json({ limit: '32kb' });

app.post('/api/admin/login', jsonParser, (req: Request, res: Response) => {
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
app.get('/api/apps', async (_req: Request, res: Response) => {
  try {
    const apps = (await readApps())
      .filter((item) => item.published)
      .sort((a, b) => {
        const tA = new Date(a.publishedAt || a.uploadedAt).getTime();
        const tB = new Date(b.publishedAt || b.uploadedAt).getTime();
        return tB - tA;
      })
      .map(toPublicRecord);
    res.json({ apps });
  } catch (err) {
    console.error('GET /api/apps error:', err);
    res.status(500).json({ error: 'የአፕሊኬሽኖችን መረጃ ማምጣት አልተቻለም።' });
  }
});

// Admin list of all APKs (drafts + published)
app.get('/api/admin/apps', requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const apps = (await readApps())
      .sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime())
      .map(toPublicRecord);
    res.json({ apps });
  } catch (err) {
    console.error('GET /api/admin/apps error:', err);
    res.status(500).json({ error: 'የአፕሊኬሽኖችን ዝርዝር ማምጣት አልተቻለም።' });
  }
});

// Initialize upload: returns either a direct Supabase signed upload URL or local mode
app.post('/api/admin/upload-init', requireAdmin, jsonParser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = req.body as { originalFileName?: unknown; sizeBytes?: unknown } | undefined;
    const rawFileName = typeof body?.originalFileName === 'string' ? body.originalFileName : '';
    const sizeBytes = typeof body?.sizeBytes === 'number' ? body.sizeBytes : 0;

    if (!rawFileName || !rawFileName.toLowerCase().endsWith('.apk')) {
      res.status(400).json({ error: 'እባክዎ ትክክለኛ የ .apk ፋይል ብቻ ይምረጡ።' });
      return;
    }
    if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
      res.status(400).json({ error: 'የፋይሉ መጠን ትክክል አይደለም።' });
      return;
    }

    if (!USE_SUPABASE) {
      res.json({ mode: 'local' });
      return;
    }

    const storedFileName = `${crypto.randomUUID()}.apk`;
    const uploadUrl = await createSupabaseSignedUploadUrl(storedFileName);
    res.json({
      mode: 'direct',
      uploadUrl,
      storedFileName,
    });
  } catch (err) {
    console.error('POST /api/admin/upload-init error:', err);
    res.status(500).json({ error: 'ፋይሉን ለመጫን ዝግጅት ማድረግ አልተቻለም።' });
  }
});

// Finalize direct Supabase upload metadata as an unpublished draft
app.post('/api/admin/apps', requireAdmin, jsonParser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = req.body as {
      appName?: unknown;
      originalFileName?: unknown;
      storedFileName?: unknown;
      version?: unknown;
      description?: unknown;
      sizeBytes?: unknown;
    } | undefined;

    const rawOriginal = typeof body?.originalFileName === 'string' ? body.originalFileName : '';
    const rawStored = typeof body?.storedFileName === 'string' ? path.basename(body.storedFileName) : '';
    const sizeBytes = typeof body?.sizeBytes === 'number' ? body.sizeBytes : 0;

    if (!rawOriginal || !rawOriginal.toLowerCase().endsWith('.apk') || !rawStored || !rawStored.endsWith('.apk')) {
      res.status(400).json({ error: 'የተላከው የኤፒኬ መረጃ ትክክል አይደለም።' });
      return;
    }

    const safeOriginal = sanitizeFileName(rawOriginal);
    const fallbackName = safeOriginal.replace(/\.apk$/i, '');
    const appName = (typeof body?.appName === 'string' && body.appName.trim() ? body.appName.trim() : fallbackName).slice(0, 80);
    const version = (typeof body?.version === 'string' && body.version.trim() ? body.version.trim() : '1.0').slice(0, 32);
    const description = (typeof body?.description === 'string' ? body.description.trim() : '').slice(0, 300);

    const newRecord: ApkRecord = {
      id: crypto.randomUUID(),
      appName,
      originalFileName: safeOriginal,
      storedFileName: rawStored,
      version,
      description,
      sizeBytes: Math.max(1, Math.round(sizeBytes)),
      uploadedAt: new Date().toISOString(),
      published: false,
      publishedAt: null,
      downloadCount: 0,
    };

    const apps = await readApps();
    apps.push(newRecord);
    await writeApps(apps);

    res.status(201).json({ app: toPublicRecord(newRecord) });
  } catch (err) {
    console.error('POST /api/admin/apps error:', err);
    res.status(500).json({ error: 'የአፕሊኬሽኑን መረጃ ማስቀመጥ አልተቻለም።' });
  }
});

// Local disk fallback upload endpoint (used when Supabase env vars are not set)
app.post(
  '/api/admin/upload',
  requireAdmin,
  (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (USE_SUPABASE) {
      res.status(400).json({ error: 'እባክዎ በቀጥታ የመጫኛ ሂደት ይጠቀሙ።' });
      return;
    }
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
  async (req: AuthenticatedRequest, res: Response) => {
    try {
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

      const apps = await readApps();
      apps.push(newRecord);
      await writeApps(apps);

      res.status(201).json({ app: toPublicRecord(newRecord) });
    } catch (err) {
      console.error('POST /api/admin/upload error:', err);
      res.status(500).json({ error: 'ፋይሉን መጫን አልተቻለም።' });
    }
  }
);

// Publish staged APK ("ልቀቅ")
app.post('/api/admin/apps/:id/publish', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = req.params.id;
    const apps = await readApps();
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
    await writeApps(apps);
    res.json({ app: toPublicRecord(apps[index]) });
  } catch (err) {
    console.error('POST /api/admin/apps/:id/publish error:', err);
    res.status(500).json({ error: 'መልቀቅ አልተቻለም።' });
  }
});

app.post('/api/admin/apps/:id/unpublish', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = req.params.id;
    const apps = await readApps();
    const index = apps.findIndex((item) => item.id === id);
    if (index === -1) {
      res.status(404).json({ error: 'አፕሊኬሽኑ አልተገኘም።' });
      return;
    }

    apps[index] = {
      ...apps[index],
      published: false,
    };
    await writeApps(apps);
    res.json({ app: toPublicRecord(apps[index]) });
  } catch (err) {
    console.error('POST /api/admin/apps/:id/unpublish error:', err);
    res.status(500).json({ error: 'ሁኔታውን መቀየር አልተቻለም።' });
  }
});

app.delete('/api/admin/apps/:id', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = req.params.id;
    const apps = await readApps();
    const index = apps.findIndex((item) => item.id === id);
    if (index === -1) {
      res.status(404).json({ error: 'አፕሊኬሽኑ አልተገኘም።' });
      return;
    }

    const [removed] = apps.splice(index, 1);
    await writeApps(apps);

    if (USE_SUPABASE) {
      await deleteSupabaseObject(removed.storedFileName);
    } else {
      const filePath = resolveConfinedApkPath(removed.storedFileName);
      if (filePath && fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }

    res.json({ deletedId: id });
  } catch (err) {
    console.error('DELETE /api/admin/apps/:id error:', err);
    res.status(500).json({ error: 'አፕሊኬሽኑን መሰረዝ አልተቻለም።' });
  }
});

// Public APK download endpoint
app.get('/api/apps/:id/download', async (req: Request, res: Response) => {
  try {
    const id = req.params.id;
    const apps = await readApps();
    const index = apps.findIndex((item) => item.id === id && item.published);
    if (index === -1) {
      res.status(404).json({ error: 'የተጠየቀው አፕሊኬሽን አልተገኘም።' });
      return;
    }

    const target = apps[index];
    const safeDownloadName = sanitizeFileName(target.originalFileName);

    if (USE_SUPABASE) {
      const signedDownloadUrl = await createSupabaseSignedDownloadUrl(
        target.storedFileName,
        safeDownloadName
      );
      apps[index] = {
        ...target,
        downloadCount: target.downloadCount + 1,
      };
      await writeApps(apps);
      res.redirect(302, signedDownloadUrl);
      return;
    }

    const filePath = resolveConfinedApkPath(target.storedFileName);
    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'የኤፒኬ ፋይሉ አልተገኘም።' });
      return;
    }

    apps[index] = {
      ...target,
      downloadCount: target.downloadCount + 1,
    };
    await writeApps(apps);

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
  } catch (err) {
    console.error('GET /api/apps/:id/download error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'ፋይሉን ማውረድ አልተቻለም።' });
    }
  }
});

export default app;
