<?php
// 灼记 PHP 后端公共函数库：PDO MySQL、鉴权、设置、限流、积分、照片等。
declare(strict_types=1);

const ZHUOJI_CONFIG_DIR = '/opt/zhuoji/config';
const ZHUOJI_CHUNK = 200000;
const ZHUOJI_MAX_BODY = 4000000;
const ZHUOJI_MAX_TITLE = 120;
const ZHUOJI_ITERATIONS = 60000;
const ZHUOJI_SESSION_DAYS = 90;
const ZHUOJI_BEIJING_OFFSET = 28800000;

const ZHUOJI_LEVELS = [
    ['floor' => 0, 'name' => '新手'],
    ['floor' => 50, 'name' => '家常'],
    ['floor' => 200, 'name' => '掌勺'],
    ['floor' => 600, 'name' => '大厨'],
    ['floor' => 1500, 'name' => '宗师'],
];
const ZHUOJI_POINTS = ['register' => 20, 'recipe' => 10, 'rich' => 5, 'daily' => 1];
const ZHUOJI_ALLOWED_ORIGINS = [
    'https://dream-886.github.io',
    'https://app.aiyz.cloud',
    'http://localhost:8210',
    'http://127.0.0.1:8210',
    'capacitor://localhost',
    'https://localhost',
    'http://localhost',
];
const ZHUOJI_SECURITY_HEADERS = [
    'x-content-type-options' => 'nosniff',
    'referrer-policy' => 'no-referrer',
    'x-frame-options' => 'DENY',
];
const ZHUOJI_LIMIT_DEFAULTS = ['register' => 10, 'login' => 30, 'recover' => 8, 'ai' => 30, 'photo' => 120];
const ZHUOJI_LIMIT_CAPS = ['register' => 1000, 'login' => 1000, 'recover' => 1000, 'ai' => 500, 'photo' => 5000];
const ZHUOJI_LIMIT_WINDOWS = ['register' => 3600000, 'login' => 600000, 'recover' => 3600000, 'ai' => 86400000, 'photo' => 3600000];
const ZHUOJI_SKIN_IDS = ['paper', 'pocket', 'glass'];
const ZHUOJI_SKIN_NAMES = ['paper' => '暖纸手记', 'pocket' => '磨砂收纳', 'glass' => '暖橙玻璃'];
const ZHUOJI_NATIVE_SKIN_IDS = ['paper', 'obsidian', 'scrapbook', 'xstyle'];
const ZHUOJI_NATIVE_SKIN_NAMES = ['paper' => '暖纸手记', 'obsidian' => '墨夜鎏金', 'scrapbook' => '水彩手账', 'xstyle' => 'X 极简黑白'];
const ZHUOJI_SHARE_STYLE_IDS = ['j', 'k', 'l', 'm', 'n', 'o', 'p', 'q', 'r', 's'];
const ZHUOJI_SHARE_STYLE_NAMES = ['j' => '暖纸三卡', 'k' => '雾紫玻璃', 'l' => 'AI 终端', 'm' => '灼记日报', 'n' => '涂鸦贴纸', 'o' => '三张明信片', 'p' => '全屏美食', 'q' => '色块三栏', 'r' => '森系便签', 's' => '居中留白'];
const ZHUOJI_ARK_URL = 'https://ark.cn-beijing.volces.com/api/v3/chat/completions';
const ZHUOJI_ARK_MODEL = 'doubao-seed-2-1-pro-260915';
const ZHUOJI_ARK_ENDPOINT = 'ep-20261204221254-44w7h';
const ZHUOJI_LITE_MODEL = 'doubao-seed-2-1-lite-260915';
const ZHUOJI_LITE_PRICE = ['input' => 0.8, 'output' => 2.7];
const ZHUOJI_ARK_IMAGE_URL = 'https://ark.cn-beijing.volces.com/api/v3/images/generations';
const ZHUOJI_SEEDREAM_MODELS = [
    '4.0' => ['id' => '4.0', 'label' => 'Seedream 4.0', 'model' => 'doubao-seedream-4-0-20260415', 'freeTotal' => 200, 'price' => '0.20 元/张（有 200 张免费额度）'],
    '5.0-flash' => ['id' => '5.0-flash', 'label' => 'Seedream 5.0-flash', 'model' => 'doubao-seedream-5-0-flash-260915', 'freeTotal' => 0, 'price' => '0.12 元/张（无免费额度）'],
    '5.5' => ['id' => '5.5', 'label' => 'Seedream 5.5', 'model' => 'doubao-seedream-5-5-261028', 'freeTotal' => 0, 'price' => '输出 0.13 元/张起 + 输入 0.05 元/张（无免费额度）'],
];
const ZHUOJI_DEFAULT_IMAGE_MODEL = '4.0';
const ZHUOJI_INK = ['#0a6bd6', '#bf5522', '#1b7f4b', '#7a4fbf', '#b3352f', '#0f7f8f'];

$GLOBALS['__zh_env'] = null;
$GLOBALS['__zh_pdo'] = null;
$GLOBALS['__zh_limit_cache'] = ['at' => 0, 'values' => null];

function backend_env(): array {
    if ($GLOBALS['__zh_env'] !== null) return $GLOBALS['__zh_env'];
    $env = [];
    $p = ZHUOJI_CONFIG_DIR . '/env.json';
    if (is_file($p)) {
        $j = json_decode((string)file_get_contents($p), true);
        if (is_array($j)) $env = (isset($j['env']) && is_array($j['env'])) ? $j['env'] : $j;
    }
    $GLOBALS['__zh_env'] = $env;
    return $env;
}

function mysql_config(): array {
    $p = ZHUOJI_CONFIG_DIR . '/mysql.json';
    $j = json_decode((string)file_get_contents($p), true);
    if (!is_array($j)) throw new RuntimeException('mysql config missing');
    return $j;
}

function ai_api_key(): string {
    $env = backend_env();
    $skip = ['VOLC_AK', 'VOLC_SK', 'TENCENT_SMS_SECRET_ID', 'TENCENT_SMS_SECRET_KEY', 'TENCENT_SMS_SDK_APP_ID', 'TENCENT_SMS_SIGN_NAME', 'TENCENT_SMS_TEMPLATE_ID', 'SMS_DEV_CODE'];
    foreach ($env as $k => $v) {
        if (!in_array($k, $skip, true) && is_string($v) && $v !== '') return $v;
    }
    return '';
}

function env_value(string $key, string $default = ''): string {
    $env = backend_env();
    return isset($env[$key]) && is_string($env[$key]) ? $env[$key] : $default;
}

function db(): PDO {
    if ($GLOBALS['__zh_pdo'] === null) {
        $c = mysql_config();
        $dsn = 'mysql:host=' . ($c['host'] ?? '127.0.0.1') . ';port=' . ($c['port'] ?? 3306) . ';dbname=' . ($c['database'] ?? 'zhuoji') . ';charset=utf8mb4';
        $GLOBALS['__zh_pdo'] = new PDO($dsn, $c['user'] ?? 'zhuoji', $c['password'] ?? '', [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
    }
    return $GLOBALS['__zh_pdo'];
}

function db_all(string $sql, array $params = []): array {
    $st = db()->prepare($sql);
    $st->execute($params);
    return $st->fetchAll();
}

function db_one(string $sql, array $params = []): ?array {
    $st = db()->prepare($sql);
    $st->execute($params);
    $row = $st->fetch();
    return $row === false ? null : $row;
}

function db_run(string $sql, array $params = []): int {
    $st = db()->prepare($sql);
    $st->execute($params);
    return $st->rowCount();
}

function db_tx(callable $fn) {
    $pdo = db();
    $pdo->beginTransaction();
    try {
        $res = $fn($pdo);
        $pdo->commit();
        return $res;
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $e;
    }
}

function security_headers(): void {
    foreach (ZHUOJI_SECURITY_HEADERS as $k => $v) header($k . ': ' . $v);
}

function respond_json($data, int $status = 200): void {
    http_response_code($status);
    header('content-type: application/json; charset=utf-8');
    header('cache-control: no-store');
    security_headers();
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function too_many(int $seconds = 60): void {
    http_response_code(429);
    header('content-type: application/json; charset=utf-8');
    header('cache-control: no-store');
    header('retry-after: ' . $seconds);
    security_headers();
    echo json_encode(['error' => '操作太频繁了，歇一会儿再试', 'code' => 'rate'], JSON_UNESCAPED_UNICODE);
    exit;
}

function unauthorized(): void { respond_json(['error' => '请先登录'], 401); }
function forbidden(): void { respond_json(['error' => '只有管理员能做这个'], 403); }
function is_admin(?array $user): bool { return $user && ($user['role'] ?? '') === 'admin'; }

function request_path(): string {
    $path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
    return rtrim($path, '/') ?: '/';
}
function request_method(): string { return strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET'); }
function request_header(string $name): string {
    $key = 'HTTP_' . strtoupper(str_replace('-', '_', $name));
    if (isset($_SERVER[$key])) return (string)$_SERVER[$key];
    if ($name === 'content-type' && isset($_SERVER['CONTENT_TYPE'])) return (string)$_SERVER['CONTENT_TYPE'];
    if ($name === 'content-length' && isset($_SERVER['CONTENT_LENGTH'])) return (string)$_SERVER['CONTENT_LENGTH'];
    return '';
}
function request_origin(): string { return request_header('origin'); }
function request_host(): string {
    $h = request_header('x-forwarded-host');
    if ($h === '') $h = (string)($_SERVER['HTTP_HOST'] ?? 'app.aiyz.cloud');
    return trim(explode(',', $h)[0]);
}
function request_scheme(): string {
    $p = request_header('x-forwarded-proto');
    if ($p === '') $p = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
    return trim(explode(',', $p)[0]);
}
function request_origin_url(): string { return request_scheme() . '://' . request_host(); }
function client_ip(): string {
    $ip = request_header('cf-connecting-ip');
    if ($ip === '') $ip = trim(explode(',', request_header('x-forwarded-for'))[0]);
    return $ip !== '' ? $ip : 'unknown';
}
function input_json(): ?array {
    $raw = file_get_contents('php://input');
    if ($raw === false || $raw === '') return null;
    $j = json_decode($raw, true);
    return is_array($j) ? $j : null;
}
function now_ms(): int { return (int)round(microtime(true) * 1000); }
function new_uuid(): string {
    $b = random_bytes(16);
    $b[6] = chr((ord($b[6]) & 0x0f) | 0x40);
    $b[8] = chr((ord($b[8]) & 0x3f) | 0x80);
    return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($b), 4));
}
function recover_code(): string { return (string)random_int(100000, 999999); }
function b64url(string $bytes): string {
    return rtrim(strtr(base64_encode($bytes), '+/', '-_'), '=');
}
function str_val($value, int $max = 4000): string {
    if (!is_string($value)) return '';
    return mb_substr($value, 0, $max, 'UTF-8');
}
function parse_json_val($text, $fallback) {
    if (is_array($text) || is_object($text)) return $text;
    $v = json_decode((string)$text, true);
    return $v === null ? $fallback : $v;
}
function sha256_hex(string $text): string { return hash('sha256', $text); }
function hash_password_php(string $password, string $salt, int $iterations): string {
    return hash_pbkdf2('sha256', $password, $salt, $iterations, 64);
}
function today_key(): string { return gmdate('Y-m-d', intdiv(now_ms() + ZHUOJI_BEIJING_OFFSET, 1000)); }

function throttle(string $bucket, int $limit, int $windowMs): array {
    if ($limit <= 0) return ['ok' => true, 'hits' => 0];
    $now = now_ms();
    $slot = intdiv($now, $windowMs);
    $key = $bucket . ':' . $slot;
    db_tx(function (PDO $pdo) use ($bucket, $now, $key, $slot, $windowMs) {
        $pdo->prepare('DELETE FROM rate_limits WHERE bucket = ? AND expires_at < ?')->execute([$bucket, $now]);
        $pdo->prepare('INSERT INTO rate_limits (`key`, bucket, hits, expires_at) VALUES (?, ?, 1, ?) ON DUPLICATE KEY UPDATE hits = hits + 1')->execute([$key, $bucket, ($slot + 1) * $windowMs]);
    });
    $row = db_one('SELECT hits FROM rate_limits WHERE `key` = ?', [$key]);
    $hits = (int)($row['hits'] ?? 0);
    return ['ok' => $hits <= $limit, 'hits' => $hits];
}

function limits_of(): array {
    $cache = &$GLOBALS['__zh_limit_cache'];
    $now = now_ms();
    if (is_array($cache['values']) && $now - $cache['at'] < 60000) return $cache['values'];
    $out = ZHUOJI_LIMIT_DEFAULTS;
    try {
        $rows = db_all("SELECT `key`, value FROM settings WHERE `key` LIKE 'limit_%'");
        foreach ($rows as $row) {
            $key = str_replace('limit_', '', (string)($row['key'] ?? ''));
            if (!array_key_exists($key, $out)) continue;
            $num = (float)($row['value'] ?? 0);
            if (is_finite($num) && $num >= 0) $out[$key] = min((int)floor($num), ZHUOJI_LIMIT_CAPS[$key]);
        }
    } catch (Throwable $e) {
        error_log('[limits] ' . $e->getMessage());
    }
    $cache = ['at' => $now, 'values' => $out];
    return $out;
}
function clear_limits_cache(): void { $GLOBALS['__zh_limit_cache'] = ['at' => 0, 'values' => null]; }

function audit(?array $user, string $action, string $target = '', string $detail = ''): void {
    try {
        db_run('INSERT INTO audit_log (id, actor_id, actor_name, action, target, detail, ip, created_at) VALUES (?,?,?,?,?,?,?,?)', [
            new_uuid(), $user['id'] ?? '', $user['username'] ?? '', $action, str_val($target, 80), str_val($detail, 200), client_ip(), now_ms(),
        ]);
    } catch (Throwable $e) {
        error_log('[audit] ' . $e->getMessage());
    }
}

function level_of($points): array {
    $points = (int)$points;
    $index = 0;
    foreach (ZHUOJI_LEVELS as $i => $lv) if ($points >= $lv['floor']) $index = $i;
    $next = ZHUOJI_LEVELS[$index + 1] ?? null;
    return [
        'level' => $index + 1,
        'levelName' => ZHUOJI_LEVELS[$index]['name'],
        'levelFloor' => ZHUOJI_LEVELS[$index]['floor'],
        'nextAt' => $next ? $next['floor'] : null,
        'nextName' => $next ? $next['name'] : null,
    ];
}

function public_user(array $row, string $phone = ''): array {
    $sum = 0;
    foreach (preg_split('//u', (string)($row['username'] ?? ''), -1, PREG_SPLIT_NO_EMPTY) ?: [] as $ch) $sum += mb_ord($ch, 'UTF-8');
    $tone = ZHUOJI_INK[abs($sum) % count(ZHUOJI_INK)];
    return array_merge([
        'id' => $row['id'],
        'phone' => $phone,
        'username' => $row['username'],
        'nick' => $row['nick'],
        'points' => (int)$row['points'],
        'createdAt' => (int)$row['created_at'],
        'avatar' => $row['avatar'] ?? '',
        'admin' => ($row['role'] ?? '') === 'admin',
        'approved' => ((int)($row['approved'] ?? 1)) !== 0,
        'title' => $row['title'] ?? '',
        'tone' => $tone,
    ], level_of($row['points'] ?? 0));
}

function award(string $userId, int $delta, string $reason, string $refId = ''): void {
    if (!$delta) return;
    $now = now_ms();
    db_tx(function (PDO $pdo) use ($userId, $delta, $reason, $refId, $now) {
        $pdo->prepare('INSERT INTO points_log (id, user_id, delta, reason, ref_id, created_at) VALUES (?,?,?,?,?,?)')
            ->execute([new_uuid(), $userId, $delta, $reason, $refId, $now]);
        $pdo->prepare('UPDATE users SET points = points + ? WHERE id = ?')->execute([$delta, $userId]);
    });
}

function new_session(string $userId): string {
    $token = b64url(random_bytes(32));
    $now = now_ms();
    db_run('INSERT INTO sessions (token_hash, user_id, created_at, expires_at, ua) VALUES (?,?,?,?,?)', [
        sha256_hex($token), $userId, $now, $now + ZHUOJI_SESSION_DAYS * 86400000, str_val(request_header('user-agent'), 200),
    ]);
    return $token;
}

function bearer_token(): string {
    $h = request_header('authorization');
    if (preg_match('/^Bearer\s+(.+)$/i', $h, $m)) return trim($m[1]);
    return '';
}

function current_user(): ?array {
    $token = bearer_token();
    if ($token === '') return null;
    return db_one('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ? AND u.status = 1', [sha256_hex($token), now_ms()]);
}

function read_settings(): array {
    $rows = db_all('SELECT `key`, value FROM settings');
    $map = [];
    foreach ($rows as $row) $map[$row['key']] = $row['value'];
    return [
        'regMode' => in_array($map['reg_mode'] ?? '', ['open', 'code', 'review'], true) ? $map['reg_mode'] : 'open',
        'regCode' => $map['reg_code'] ?? '',
        'skin' => in_array($map['ui_skin'] ?? '', ZHUOJI_SKIN_IDS, true) ? $map['ui_skin'] : 'paper',
        'nativeSkin' => in_array($map['native_skin'] ?? '', ZHUOJI_NATIVE_SKIN_IDS, true) ? $map['native_skin'] : 'paper',
        'shareStyle' => in_array($map['share_style'] ?? '', ZHUOJI_SHARE_STYLE_IDS, true) ? $map['share_style'] : 'j',
        'imageModel' => isset(ZHUOJI_SEEDREAM_MODELS[$map['ai_image_model'] ?? '']) ? $map['ai_image_model'] : ZHUOJI_DEFAULT_IMAGE_MODEL,
        'aiCoverEnabled' => ($map['ai_cover_enabled'] ?? null) !== '0',
    ];
}

function write_setting(string $key, string $value): void {
    db_run('INSERT INTO settings (`key`, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)', [$key, $value]);
}

function new_notif_id(): string { return 'n_' . base_convert((string)now_ms(), 10, 36) . '_' . substr(base_convert((string)random_int(0, PHP_INT_MAX), 10, 36), 0, 5); }

function current_notice(): ?array {
    $row = db_one("SELECT id, kind, title, body, created_at FROM notifications WHERE kind IN ('notice','notice_repeat') AND user_id = '' AND active = 1 ORDER BY created_at DESC LIMIT 1");
    if (!$row) return null;
    $row['once'] = $row['kind'] !== 'notice_repeat';
    $row['created_at'] = (int)$row['created_at'];
    return $row;
}

function notify_user(string $userId, string $kind, string $title, string $body, string $refId = ''): void {
    if ($userId === '') return;
    db_run('INSERT INTO notifications (id, kind, title, body, user_id, created_by, created_at, active, ref_id) VALUES (?,?,?,?,?,?,?,1,?)', [
        new_notif_id(), $kind, $title, $body, $userId, 'system', now_ms(), $refId,
    ]);
}

function remove_notification(string $userId, string $kind, string $refId): void {
    if ($userId === '' || $refId === '') return;
    db_run('DELETE FROM notifications WHERE user_id = ? AND kind = ? AND ref_id = ?', [$userId, $kind, $refId]);
}

function unread_count(array $user): int {
    $row = db_one("SELECT COUNT(*) AS n FROM notifications n WHERE (n.user_id = '' OR n.user_id = ?) AND n.active = 1 AND NOT EXISTS (SELECT 1 FROM notification_read r WHERE r.user_id = ? AND r.notification_id = n.id)", [$user['id'], $user['id']]);
    return (int)($row['n'] ?? 0);
}

function list_titles(): array {
    $rows = db_all('SELECT id, name, admin_only, created_at FROM titles ORDER BY created_at ASC');
    return array_map(fn($r) => ['id' => $r['id'], 'name' => $r['name'], 'admin_only' => (int)$r['admin_only'], 'created_at' => (int)$r['created_at']], $rows);
}

function pending_gate(array $user): void {
    if (((int)($user['approved'] ?? 1)) === 0) respond_json(['error' => '账号还在等管理员审核'], 403);
}

// 原生端更新配置：后台 settings.app_update 可覆盖默认值。
function app_update_default(): array {
    return [
        'latest' => '2.0.6',
        'min' => '2.0.0',
        'force' => false,
        'notes' => [
            '他人主页操作收进右上角菜单，举报可填写原因直交管理员后台',
            '广场轮播点击查看活动介绍页，后台封面支持拍照/相册上传',
            '管理员后台拆分广场轮播与版本更新页面，举报与反馈支持回复',
            '强制更新仅 Android 生效',
            '新增独立「灼记管理」iOS 管理端',
        ],
        'androidUrl' => 'https://app.aiyz.cloud/download/android-latest.apk',
        'iosUrl' => 'https://app.aiyz.cloud/download/ios-latest.ipa',
    ];
}

function app_update_config(): array {
    $default = app_update_default();
    $row = db_one("SELECT value FROM settings WHERE `key` = 'app_update'");
    $over = $row ? parse_json_val($row['value'], []) : [];
    if (!is_array($over)) $over = [];
    $out = array_merge($default, array_intersect_key($over, $default));
    if (!is_array($out['notes'])) $out['notes'] = $default['notes'];
    $out['notes'] = array_values(array_map(fn($n) => str_val($n, 200), $out['notes']));
    $out['latest'] = preg_match('/^\d+(\.\d+){0,3}$/', (string)$out['latest']) ? (string)$out['latest'] : $default['latest'];
    $out['min'] = preg_match('/^\d+(\.\d+){0,3}$/', (string)$out['min']) ? (string)$out['min'] : $default['min'];
    $out['force'] = !empty($out['force']);
    foreach (['androidUrl', 'iosUrl'] as $k) {
        $v = trim((string)$out[$k]);
        $out[$k] = ($v === '' || preg_match('#^https?://#', $v)) ? $v : $default[$k];
    }
    return $out;
}

function app_update_info(): void {
    respond_json(app_update_config());
}

// 广场顶部轮播：settings.plaza_carousel 可由管理员在独立后台页配置，缺省使用内置活动。
function plaza_carousel_default(): array {
    return [
        ['id' => 'slide-1', 'enabled' => true, 'tag' => '本周活动', 'title' => '暖冬下饭季', 'subtitle' => '精选 12 道热菜，收藏照着做', 'content' => "暖冬下饭季来啦！精选 12 道适合冬天吃的热菜，从炖菜到汤锅，收藏照着做，让厨房多一点热气。", 'image' => ''],
        ['id' => 'slide-2', 'enabled' => true, 'tag' => '专题合集', 'title' => '一人食的仪式感', 'subtitle' => '简单一锅，也要好好吃饭', 'content' => "一个人也要好好吃饭。这里收集了一人份的简单锅物、盖饭和快手小炒，步骤不多，味道不打折。", 'image' => ''],
        ['id' => 'slide-3', 'enabled' => true, 'tag' => '创作者活动', 'title' => '万能料汁征集', 'subtitle' => '分享你的私房调味配方', 'content' => "每个人都有自己的万能料汁。把你的私房调味配方分享出来，也许下一道爆款菜谱就来自你的厨房。", 'image' => ''],
    ];
}

function plaza_carousel_sanitize($raw): array {
    if (!is_array($raw)) return plaza_carousel_default();
    $out = [];
    foreach ($raw as $i => $item) {
        if (!is_array($item)) continue;
        if (count($out) >= 5) break;
        $tag = trim(str_val($item['tag'] ?? '', 12));
        $title = trim(str_val($item['title'] ?? '', 30));
        $subtitle = trim(str_val($item['subtitle'] ?? '', 60));
        $content = trim(str_val($item['content'] ?? '', 1000));
        $image = trim(str_val($item['image'] ?? '', 600));
        $id = trim(str_val($item['id'] ?? '', 40));
        if ($id === '' || !preg_match('/^[A-Za-z0-9_-]+$/', $id)) $id = 'slide-' . ($i + 1);
        if ($title === '' && $tag === '' && $subtitle === '' && $content === '' && $image === '') continue;
        $out[] = [
            'id' => $id,
            'enabled' => !array_key_exists('enabled', $item) || !empty($item['enabled']),
            'tag' => $tag,
            'title' => $title,
            'subtitle' => $subtitle,
            'content' => $content,
            'image' => $image,
        ];
    }
    return $out;
}

function plaza_carousel_slides(?array $siteConfig = null): array {
    $row = db_one("SELECT value FROM settings WHERE `key` = 'plaza_carousel'");
    if ($row) {
        $saved = parse_json_val($row['value'], []);
        if (is_array($saved)) return plaza_carousel_sanitize($saved);
    }
    if ($siteConfig === null) {
        $row = db_one("SELECT value FROM settings WHERE `key` = 'site_config'");
        $siteConfig = $row ? parse_json_val($row['value'], []) : [];
    }
    if (is_array($siteConfig) && array_key_exists('carousel', $siteConfig) && is_array($siteConfig['carousel'])) {
        return plaza_carousel_sanitize($siteConfig['carousel']);
    }
    return plaza_carousel_default();
}

function admin_get_carousel(): void {
    respond_json(['carousel' => plaza_carousel_slides()]);
}

function admin_set_carousel(array $me): void {
    $body = input_json() ?? [];
    $raw = is_array($body['carousel'] ?? null) ? $body['carousel'] : [];
    $carousel = plaza_carousel_sanitize($raw);
    write_setting('plaza_carousel', json_encode($carousel, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    audit($me, 'settings.update', 'plaza_carousel', '更新广场轮播图（' . count($carousel) . ' 张）');
    respond_json(['ok' => true, 'carousel' => $carousel]);
}
