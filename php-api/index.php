<?php
// 灼记 PHP 后端统一入口：/api/* 全部从这里路由。
declare(strict_types=1);
ini_set('error_log', '/opt/zhuoji/site/api/error.log');

require __DIR__ . '/lib.php';
require __DIR__ . '/auth.php';
require __DIR__ . '/recipes.php';
require __DIR__ . '/social.php';
require __DIR__ . '/admin.php';
if (is_file(__DIR__ . '/ai.php')) require __DIR__ . '/ai.php';

$origin = request_origin();
if (in_array($origin, ZHUOJI_ALLOWED_ORIGINS, true)) {
    header('access-control-allow-origin: ' . $origin);
    header('access-control-allow-credentials: true');
}
header('vary: origin');
if (request_method() === 'OPTIONS') {
    http_response_code(204);
    header('access-control-allow-methods: GET, POST, PUT, DELETE, OPTIONS');
    header('access-control-allow-headers: content-type, authorization');
    header('access-control-max-age: 86400');
    exit;
}

$method = request_method();
$path = request_path();

try {
    if ($path === '/api/health') {
        $row = db_one('SELECT COUNT(*) AS n FROM recipes WHERE deleted = 0');
        respond_json(['ok' => true, 'recipes' => (int)($row['n'] ?? 0), 'at' => now_ms()]);
    }

    $photoMatch = null;
    if (preg_match('#^/api/photos/([^/]+)$#', $path, $m)) $photoMatch = $m;
    if ($photoMatch && $method === 'GET') serve_photo(urldecode($photoMatch[1]), (string)($_GET['k'] ?? 'full'));

    if ($path === '/api/auth/mode' && $method === 'GET') {
        $site = read_settings();
        respond_json(['mode' => $site['regMode']]);
    }
    if ($path === '/api/skin' && $method === 'GET') {
        $site = read_settings();
        respond_json(['skin' => $site['skin'], 'nativeSkin' => $site['nativeSkin'], 'shareStyle' => $site['shareStyle']]);
    }
    if ($path === '/api/app/update' && $method === 'GET') app_update_info();
    if ($path === '/api/auth/register' && $method === 'POST') register_user();
    if ($path === '/api/auth/login' && $method === 'POST') login_user();
    if ($path === '/api/auth/recover' && $method === 'POST') recover_account();

    $user = current_user();

    if ($path === '/api/auth/me') {
        if (!$user) unauthorized();
        $phoneRow = db_one('SELECT phone FROM user_phones WHERE user_id = ?', [$user['id']]);
        $phone = $phoneRow ? $phoneRow['phone'] : '';
        $pub = public_user($user, $phone);
        $pub['phone'] = $phone;
        respond_json(['user' => $pub, 'stats' => user_stats($user)]);
    }
    if ($path === '/api/auth/phone/send-code' && $method === 'POST') phone_send_code($user);
    if ($path === '/api/auth/phone/login' && $method === 'POST') phone_login();
    if ($path === '/api/auth/phone/bind' && $method === 'POST') { if (!$user) unauthorized(); phone_bind($user); }
    if ($path === '/api/auth/delete' && $method === 'POST') { if (!$user) unauthorized(); self_delete_account($user); }

    if ($path === '/api/blocks' && $method === 'GET') { if (!$user) unauthorized(); list_blocks($user); }
    if ($path === '/api/blocks' && $method === 'POST') { if (!$user) unauthorized(); add_block($user); }
    if (preg_match('#^/api/blocks/([^/]+)$#', $path, $m) && $method === 'DELETE') {
        if (!$user) unauthorized();
        remove_block($user, urldecode($m[1]));
    }

    if ($path === '/api/notice' && $method === 'GET') {
        if (!$user) unauthorized();
        $notice = current_notice();
        if (!$notice) respond_json(['notice' => null]);
        if ($notice['once'] === false) respond_json(['notice' => $notice]);
        $seen = db_one('SELECT 1 AS ok FROM notification_read WHERE user_id = ? AND notification_id = ?', [$user['id'], $notice['id']]);
        respond_json(['notice' => $seen ? null : $notice]);
    }
    if ($path === '/api/notice/seen' && $method === 'POST') {
        if (!$user) unauthorized();
        $body = input_json() ?? [];
        $id = trim(str_val($body['id'] ?? '', 60));
        if ($id === '') respond_json(['ok' => false], 400);
        db_run('INSERT IGNORE INTO notification_read (user_id, notification_id, read_at) VALUES (?,?,?)', [$user['id'], $id, now_ms()]);
        respond_json(['ok' => true, 'unread' => unread_count($user)]);
    }

    if ($path === '/api/feedback' && $method === 'POST') { if (!$user) unauthorized(); submit_feedback($user); }

    if ($path === '/api/notifications' && $method === 'GET') {
        if (!$user) unauthorized();
        $rows = db_all("SELECT n.id, n.kind, n.title, n.body, n.created_at, CASE WHEN r.notification_id IS NULL THEN 0 ELSE 1 END AS seen FROM notifications n LEFT JOIN notification_read r ON r.notification_id = n.id AND r.user_id = ? WHERE (n.user_id = '' OR n.user_id = ?) AND n.active = 1 ORDER BY n.created_at DESC LIMIT 60", [$user['id'], $user['id']]);
        foreach ($rows as &$r) { $r['created_at'] = (int)$r['created_at']; $r['seen'] = (int)$r['seen']; }
        respond_json(['list' => $rows, 'unread' => unread_count($user)]);
    }
    if ($path === '/api/notifications/count' && $method === 'GET') {
        if (!$user) unauthorized();
        respond_json(['unread' => unread_count($user)]);
    }
    if ($path === '/api/notifications/read' && $method === 'POST') {
        if (!$user) unauthorized();
        $body = input_json() ?? [];
        $now = now_ms();
        if (!empty($body['all'])) {
            db_run("INSERT IGNORE INTO notification_read (user_id, notification_id, read_at) SELECT ?, n.id, ? FROM notifications n WHERE (n.user_id = '' OR n.user_id = ?) AND n.active = 1 AND NOT EXISTS (SELECT 1 FROM notification_read r WHERE r.user_id = ? AND r.notification_id = n.id)", [$user['id'], $now, $user['id'], $user['id']]);
            respond_json(['ok' => true, 'unread' => 0]);
        }
        $id = trim(str_val($body['id'] ?? '', 60));
        if ($id === '') respond_json(['error' => '要说明是哪一条'], 400);
        $exists = db_one("SELECT 1 AS ok FROM notifications WHERE id = ? AND (user_id = '' OR user_id = ?)", [$id, $user['id']]);
        if (!$exists) respond_json(['error' => '没有这条通知'], 404);
        db_run('INSERT IGNORE INTO notification_read (user_id, notification_id, read_at) VALUES (?,?,?)', [$user['id'], $id, $now]);
        respond_json(['ok' => true, 'unread' => unread_count($user)]);
    }

    if ($path === '/api/ai/status' && $method === 'GET') { if (!$user) unauthorized(); ai_status($user); }
    if ($path === '/api/ai/scan' && $method === 'POST') { if (!$user) unauthorized(); ai_scan($user); }
    if ($path === '/api/ai/import' && $method === 'POST') { if (!$user) unauthorized(); ai_import($user); }
    if ($path === '/api/ai/formula' && $method === 'POST') { if (!$user) unauthorized(); ai_formula($user); }

    if ($path === '/api/auth/profile' && $method === 'POST') { if (!$user) unauthorized(); update_profile($user); }
    if ($path === '/api/auth/titles' && $method === 'GET') {
        if (!$user) unauthorized();
        $titles = array_values(array_filter(list_titles(), fn($t) => !$t['admin_only'] || ($user['role'] ?? '') === 'admin'));
        respond_json(['titles' => $titles]);
    }
    if ($path === '/api/auth/points' && $method === 'GET') {
        if (!$user) unauthorized();
        $rows = db_all('SELECT delta, reason, ref_id, created_at FROM points_log WHERE user_id = ? ORDER BY created_at DESC LIMIT 100', [$user['id']]);
        foreach ($rows as &$r) { $r['delta'] = (int)$r['delta']; $r['created_at'] = (int)$r['created_at']; }
        respond_json(['points' => (int)$user['points'], 'list' => $rows]);
    }
    if ($path === '/api/auth/logout' && $method === 'POST') {
        if (!$user) unauthorized();
        db_run('DELETE FROM sessions WHERE token_hash = ?', [sha256_hex(bearer_token())]);
        respond_json(['ok' => true]);
    }

    if (preg_match('#^/api/users/([^/]+)/report$#', $path, $m) && $method === 'POST') {
        if (!$user) unauthorized();
        pending_gate($user);
        report_user($user, urldecode($m[1]));
    }
    if (preg_match('#^/api/users/([^/]+)/follow$#', $path, $m) && $method === 'POST') {
        if (!$user) unauthorized();
        user_follow_toggle($user, urldecode($m[1]));
    }
    if (preg_match('#^/api/users/([^/]+)/followers$#', $path, $m) && $method === 'GET') {
        if (!$user) unauthorized();
        user_people_list($user, urldecode($m[1]), true);
    }
    if (preg_match('#^/api/users/([^/]+)/following$#', $path, $m) && $method === 'GET') {
        if (!$user) unauthorized();
        user_people_list($user, urldecode($m[1]), false);
    }
    if (preg_match('#^/api/users/([^/]+)$#', $path, $m) && $method === 'GET') {
        if (!$user) unauthorized();
        user_profile_get($user, urldecode($m[1]));
    }

    if ($path === '/api/library/favorites' || $path === '/api/library/cooklog') {
        if (!$user) unauthorized();
        library_favorites_cooklog($user, str_ends_with($path, '/favorites'));
    }

    if ($path === '/api/site/config' && $method === 'GET') {
        if (!$user) unauthorized();
        $row = db_one("SELECT value FROM settings WHERE `key` = 'site_config'");
        $cfg = $row ? parse_json_val($row['value'], []) : [];
        if (!is_array($cfg)) $cfg = [];
        $cfg['carousel'] = plaza_carousel_slides($cfg);
        respond_json(['siteConfig' => $cfg]);
    }

    if (str_starts_with($path, '/api/admin/')) {
        if (!$user) unauthorized();
        if (!is_admin($user)) forbidden();

        if ($path === '/api/admin/users' && $method === 'GET') admin_list_users();
        if ($path === '/api/admin/recipes' && $method === 'GET') admin_list_recipes();
        if ($path === '/api/admin/overview' && $method === 'GET') respond_json(admin_overview());
        if ($path === '/api/admin/audit' && $method === 'GET') admin_audit_list();
        if ($path === '/api/admin/reports' && $method === 'GET') admin_list_reports();
        if ($path === '/api/admin/feedback' && $method === 'GET') admin_list_feedback();
        if (preg_match('#^/api/admin/feedback/([^/]+)$#', $path, $m) && in_array($method, ['POST', 'DELETE'], true)) admin_handle_feedback($user, urldecode($m[1]));
        if (preg_match('#^/api/admin/reports/([^/]+)$#', $path, $m) && $method === 'POST') admin_handle_report($user, urldecode($m[1]));
        if ($path === '/api/admin/ai/quota' && $method === 'GET') ai_quota();
        if ($path === '/api/admin/ai/covers' && $method === 'GET') admin_ai_covers();
        if ($path === '/api/admin/ai/covers' && $method === 'POST') admin_generate_cover($user);
        if ($path === '/api/admin/settings' && $method === 'GET') admin_get_settings();
        if ($path === '/api/admin/settings' && $method === 'POST') admin_set_settings($user);
        if ($path === '/api/admin/carousel' && $method === 'GET') admin_get_carousel();
        if ($path === '/api/admin/carousel' && $method === 'POST') admin_set_carousel($user);
        if ($path === '/api/admin/carousel/push' && $method === 'POST') admin_push_carousel($user);
        if ($path === '/api/admin/notice/push' && $method === 'POST') admin_push_notice($user);
        if ($path === '/api/admin/site/config' && $method === 'POST') admin_set_site_config($user);
        if ($path === '/api/admin/titles' && $method === 'POST') admin_add_title($user);
        if ($path === '/api/admin/notice' && $method === 'GET') respond_json(['notice' => current_notice()]);
        if ($path === '/api/admin/notice' && $method === 'POST') admin_send_notice($user);
        if ($path === '/api/admin/notice' && $method === 'DELETE') admin_clear_notice($user);
        if (preg_match('#^/api/admin/titles/([^/]+)$#', $path, $m) && $method === 'DELETE') admin_delete_title($user, urldecode($m[1]));
        if (preg_match('#^/api/admin/users/([^/]+)$#', $path, $m)) {
            $targetId = urldecode($m[1]);
            if (in_array($method, ['POST', 'PUT'], true)) admin_patch_user($user, $targetId);
            if ($method === 'DELETE') admin_delete_user($user, $targetId);
        }
        if (preg_match('#^/api/admin/recipes/([^/]+)$#', $path, $m) && in_array($method, ['POST', 'PUT'], true)) admin_flag_recipe($user, urldecode($m[1]));
        respond_json(['error' => '没有这个管理接口'], 404);
    }

    if (preg_match('#^/api/recipes/([^/]+)/ai-cover$#', $path, $m) && $method === 'POST') {
        if (!$user) unauthorized();
        pending_gate($user);
        generate_recipe_cover($user, urldecode($m[1]), ['admin' => false]);
    }
    if (preg_match('#^/api/recipes/([^/]+)/ai-cover/optimized$#', $path, $m) && $method === 'POST') {
        if (!$user) unauthorized();
        pending_gate($user);
        optimize_recipe_cover($user, urldecode($m[1]));
    }
    if ($path === '/api/recipes') {
        if (!$user) unauthorized();
        pending_gate($user);
        if ($method === 'GET') list_recipes($user);
        if ($method === 'POST' || $method === 'PUT') save_recipe($user);
    }
    if (preg_match('#^/api/recipes/([^/]+)/like$#', $path, $m) && $method === 'POST') {
        if (!$user) unauthorized();
        pending_gate($user);
        recipe_like_toggle($user, urldecode($m[1]));
    }
    if (preg_match('#^/api/recipes/([^/]+)/report$#', $path, $m) && $method === 'POST') {
        if (!$user) unauthorized();
        pending_gate($user);
        report_recipe($user, urldecode($m[1]));
    }
    if (preg_match('#^/api/recipes/([^/]+)$#', $path, $m)) {
        if (!$user) unauthorized();
        pending_gate($user);
        $id = urldecode($m[1]);
        if ($method === 'GET') {
            $row = recipe_row_for_user($id, $user['id']);
            if (!$row) respond_json(['error' => '没有这道菜'], 404);
            respond_json(['recipe' => to_recipe($row)]);
        }
        if ($method === 'POST' || $method === 'PUT') save_recipe($user, $id);
        if ($method === 'DELETE') delete_recipe($user, $id);
    }
    if ($path === '/api/photos' && $method === 'POST') {
        if (!$user) unauthorized();
        pending_gate($user);
        upload_photo($user);
    }

    respond_json(['error' => '没有这个接口'], 404);
} catch (Throwable $e) {
    error_log('[api] ' . $method . ' ' . $path . ' ' . $e->getMessage() . "\n" . $e->getTraceAsString());
    respond_json(['error' => '服务器开小差了，稍后再试'], 500);
}
