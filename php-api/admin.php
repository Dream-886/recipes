<?php
// 管理员后台：概览、用户、菜谱、设置、称号、公告、日志、首页运营配置。
declare(strict_types=1);

function admin_overview(): array {
    $now = now_ms();
    $localTs = intdiv($now + ZHUOJI_BEIJING_OFFSET, 1000);
    $y = (int)gmdate('Y', $localTs);
    $m = (int)gmdate('n', $localTs);
    $d = (int)gmdate('j', $localTs);
    $dayStart = gmmktime(0, 0, 0, $m, $d, $y) * 1000 - ZHUOJI_BEIJING_OFFSET;
    $monthStart = gmmktime(0, 0, 0, $m, 1, $y) * 1000 - ZHUOJI_BEIJING_OFFSET;
    $weekStart = $dayStart - 6 * 86400000;

    $one = function (string $sql, array $params = []) {
        $row = db_one($sql, $params);
        return (int)($row['n'] ?? 0);
    };
    $users = $one('SELECT COUNT(*) AS n FROM users');
    $recipes = $one('SELECT COUNT(*) AS n FROM recipes WHERE deleted = 0');
    $photoRow = db_one('SELECT COUNT(*) AS n, COALESCE(SUM(size), 0) AS bytes FROM photo_meta');
    $photos = (int)($photoRow['n'] ?? 0);
    $newUsers = $one('SELECT COUNT(*) AS n FROM users WHERE created_at >= ?', [$dayStart]);
    $newRecipes = $one('SELECT COUNT(*) AS n FROM recipes WHERE deleted = 0 AND created_at >= ?', [$dayStart]);
    $active = $one('SELECT COUNT(*) AS n FROM users WHERE last_login_at >= ?', [$weekStart]);
    $pending = $one('SELECT COUNT(*) AS n FROM users WHERE approved = 0');
    $hidden = $one('SELECT COUNT(*) AS n FROM recipes WHERE deleted = 1');
    $todayUsage = usage_since($dayStart, ZHUOJI_ARK_MODEL);
    $monthUsage = usage_since($monthStart, ZHUOJI_ARK_MODEL);
    $weekRows = db_all('SELECT created_at FROM ai_usage WHERE created_at >= ? AND model = ?', [$weekStart, ZHUOJI_ARK_MODEL]);
    $liteQuota = ai_free_quota(ZHUOJI_LITE_MODEL, 'ai_baseline_lite');
    $liteToday = usage_since($dayStart, ZHUOJI_LITE_MODEL);
    $liteMonth = usage_since($monthStart, ZHUOJI_LITE_MODEL);
    $proQuota = ai_free_quota(ZHUOJI_ARK_MODEL, 'ai_baseline');
    $aiBills = ai_billing_rows();

    $days = [];
    for ($i = 6; $i >= 0; $i--) {
        $start = $dayStart - $i * 86400000;
        $end = $start + 86400000;
        $calls = 0;
        foreach ($weekRows as $row) {
            $at = (int)($row['created_at'] ?? 0);
            if ($at >= $start && $at < $end) $calls++;
        }
        $days[] = ['start' => $start, 'calls' => $calls];
    }

    return [
        'users' => $users,
        'recipes' => $recipes,
        'photos' => $photos,
        'today' => ['newUsers' => $newUsers, 'newRecipes' => $newRecipes, 'scans' => $todayUsage['calls']],
        'week' => ['active' => $active, 'days' => $days],
        'month' => ['calls' => $monthUsage['calls'], 'tokens' => $monthUsage['total']],
        'pending' => ['users' => $pending, 'hidden' => $hidden],
        'storage' => ['photos' => $photos, 'bytes' => (int)($photoRow['bytes'] ?? 0)],
        'aiPro' => $aiBills['rows'][0] ?? ['model' => ZHUOJI_ARK_MODEL, 'free' => $proQuota['free'], 'usage' => ['today' => $todayUsage, 'month' => $monthUsage]],
        'aiLite' => $aiBills['rows'][1] ?? ['model' => ZHUOJI_LITE_MODEL, 'free' => $liteQuota['free'], 'usage' => ['today' => $liteToday, 'month' => $liteMonth], 'pricing' => ZHUOJI_LITE_PRICE],
        'aiBills' => $aiBills['rows'],
        'aiImage' => ai_image_quota(),
    ];
}

function admin_list_users(): void {
    $rows = db_all('SELECT u.id, u.username, u.nick, u.points, u.role, u.status, u.approved, u.title, u.avatar, u.created_at, u.last_login_at, (SELECT COUNT(*) FROM recipes r WHERE r.author_id = u.id AND r.deleted = 0) AS recipe_count FROM users u ORDER BY u.created_at DESC LIMIT 200');
    foreach ($rows as &$r) {
        $r['points'] = (int)$r['points']; $r['status'] = (int)$r['status']; $r['approved'] = (int)$r['approved'];
        $r['created_at'] = (int)$r['created_at']; $r['last_login_at'] = (int)$r['last_login_at']; $r['recipe_count'] = (int)$r['recipe_count'];
    }
    respond_json(['users' => $rows, 'stats' => admin_overview()]);
}

function admin_list_recipes(): void {
    $rows = db_all('SELECT id, title, author_name, author_id, updated_at, deleted, IF(JSON_VALID(image_ids), JSON_LENGTH(image_ids), 0) AS imgs, ai_cover FROM recipes ORDER BY updated_at DESC LIMIT 300');
    foreach ($rows as &$r) {
        $r['updated_at'] = (int)$r['updated_at']; $r['deleted'] = (int)$r['deleted']; $r['imgs'] = (int)$r['imgs'];
    }
    respond_json(['recipes' => $rows, 'stats' => admin_overview()]);
}

function admin_patch_user(array $me, string $id): void {
    $body = input_json() ?? [];
    $target = db_one('SELECT * FROM users WHERE id = ?', [$id]);
    if (!$target) respond_json(['error' => '没有这个账号'], 404);
    $self = $target['id'] === $me['id'];
    $notes = [];
    $changes = [];

    if (in_array($body['status'] ?? null, [0, 1], true) && !$self) {
        $status = (int)$body['status'];
        db_run('UPDATE users SET status = ? WHERE id = ?', [$status, $id]);
        if ($status === 0) db_run('DELETE FROM sessions WHERE user_id = ?', [$id]);
        $notes[] = $status === 0
            ? ['账号已被停用', '管理员停用了这个账号。有疑问可以联系管理员恢复。']
            : ['账号已恢复', '账号现在可以正常使用了。'];
        $changes[] = $status === 0 ? '停用账号' : '恢复账号';
    }
    if (in_array($body['role'] ?? null, ['admin', 'user'], true) && !$self) {
        db_run('UPDATE users SET role = ? WHERE id = ?', [$body['role'], $id]);
        $notes[] = $body['role'] === 'admin'
            ? ['现在你是管理员', '「我的」里多出了管理员设置，可以管理用户和菜谱。']
            : ['权限已调整', '管理员权限已被收回，现在是普通用户。'];
        $changes[] = $body['role'] === 'admin' ? '设为管理员' : '降为普通用户';
    }
    if (in_array($body['approved'] ?? null, [0, 1], true)) {
        $approved = (int)$body['approved'];
        db_run('UPDATE users SET approved = ? WHERE id = ?', [$approved, $id]);
        if ($approved === 1) $notes[] = ['账号已通过审核', '现在可以添加和查看菜谱了。'];
        $changes[] = $approved === 1 ? '通过审核' : '取消审核';
    }
    if (is_string($body['nick'] ?? null) && trim($body['nick']) !== '') {
        $nick = trim(str_val($body['nick'], 16));
        db_run('UPDATE users SET nick = ? WHERE id = ?', [$nick, $id]);
        db_run('UPDATE recipes SET author_name = ? WHERE author_id = ?', [$nick, $id]);
        $changes[] = "昵称改为「{$nick}」";
    }
    if (is_string($body['username'] ?? null) && trim($body['username']) !== '') {
        $username = trim(str_val($body['username'], 24));
        if (!preg_match('/^[a-zA-Z0-9_\x{4e00}-\x{9fa5}]{2,24}$/u', $username)) respond_json(['error' => '用户名格式不对'], 400);
        $lower = strtolower($username);
        $clash = db_one('SELECT id FROM users WHERE username_lower = ? AND id != ?', [$lower, $id]);
        if ($clash) respond_json(['error' => '这个用户名有人用了'], 409);
        db_run('UPDATE users SET username = ?, username_lower = ? WHERE id = ?', [$username, $lower, $id]);
        $changes[] = "用户名改为「{$username}」";
    }
    if (is_string($body['password'] ?? null) && $body['password'] !== '') {
        if (strlen($body['password']) < 6) respond_json(['error' => '密码至少 6 位'], 400);
        $salt = b64url(random_bytes(16));
        $passHash = hash_password_php($body['password'], $salt, ZHUOJI_ITERATIONS);
        db_run('UPDATE users SET pass_hash = ?, salt = ?, iterations = ? WHERE id = ?', [$passHash, $salt, ZHUOJI_ITERATIONS, $id]);
        db_run('DELETE FROM sessions WHERE user_id = ?', [$id]);
        $notes[] = ['密码已被重置', '管理员重置了你的密码，原来的登录已经失效，请用新密码重新登录并尽快改掉。'];
        $changes[] = '重置密码';
    }
    if (array_key_exists('avatar', $body) && is_string($body['avatar'])) {
        $avatar = trim(str_val($body['avatar'], 300));
        if ($avatar !== '' && !preg_match('/^https?:\/\//', $avatar) && !str_starts_with($avatar, '/api/photos/')) {
            respond_json(['error' => '头像地址不对'], 400);
        }
        db_run('UPDATE users SET avatar = ? WHERE id = ?', [$avatar, $id]);
        $changes[] = '更换头像';
    }
    if (is_int($body['points'] ?? null) || is_float($body['points'] ?? null)) {
        $points = max(0, min(1000000, (int)floor((float)$body['points'])));
        db_run('UPDATE users SET points = ? WHERE id = ?', [$points, $id]);
        $changes[] = "积分改为 {$points}";
    }
    if (array_key_exists('title', $body) && is_string($body['title'])) {
        $title = trim(str_val($body['title'], 24));
        if ($title !== '') {
            $found = db_one('SELECT admin_only FROM titles WHERE name = ?', [$title]);
            if (!$found) respond_json(['error' => '没有这个称号'], 400);
        }
        db_run('UPDATE users SET title = ? WHERE id = ?', [$title, $id]);
        $changes[] = $title !== '' ? "称号改为「{$title}」" : '清空称号';
    }
    if ($changes) audit($me, 'user.update', $target['username'], implode('、', $changes));
    foreach ($notes as $n) notify_user($id, 'account', $n[0], $n[1]);
    respond_json(['ok' => true]);
}

function admin_delete_user(array $me, string $id): void {
    if ($id === $me['id']) respond_json(['error' => '不能删自己'], 400);
    $target = db_one('SELECT id, username FROM users WHERE id = ?', [$id]);
    if (!$target) respond_json(['error' => '没有这个账号'], 404);
    db_tx(function (PDO $pdo) use ($id) {
        $pdo->prepare('UPDATE recipes SET deleted = 1, updated_at = ? WHERE author_id = ?')->execute([now_ms(), $id]);
        $pdo->prepare('DELETE FROM sessions WHERE user_id = ?')->execute([$id]);
        $pdo->prepare('DELETE FROM points_log WHERE user_id = ?')->execute([$id]);
        $pdo->prepare('DELETE FROM users WHERE id = ?')->execute([$id]);
    });
    audit($me, 'user.delete', $target['username'], '连同其菜谱一起软删');
    respond_json(['ok' => true]);
}

function admin_flag_recipe(array $me, string $id): void {
    $body = input_json() ?? [];
    $deleted = !empty($body['deleted']) ? 1 : 0;
    db_run('UPDATE recipes SET deleted = ?, updated_at = ? WHERE id = ?', [$deleted, now_ms(), $id]);
    $row = db_one('SELECT title FROM recipes WHERE id = ?', [$id]);
    audit($me, $deleted ? 'recipe.hide' : 'recipe.restore', $row['title'] ?? $id);
    respond_json(['ok' => true]);
}

function admin_get_settings(): void {
    respond_json(array_merge(read_settings(), ['titles' => list_titles(), 'limits' => limits_of(), 'appUpdate' => app_update_config()]));
}

function admin_set_settings(array $me): void {
    $body = input_json() ?? [];
    $changes = [];
    $changed = false;
    if (is_string($body['regMode'] ?? null)) {
        if (!in_array($body['regMode'], ['open', 'code', 'review'], true)) respond_json(['error' => '没有这个注册模式'], 400);
        write_setting('reg_mode', $body['regMode']); $changes[] = '注册模式 ' . $body['regMode']; $changed = true;
    }
    if (is_string($body['regCode'] ?? null)) {
        write_setting('reg_code', strtoupper(trim(str_val($body['regCode'], 32)))); $changes[] = '更新邀请码'; $changed = true;
    }
    if (is_string($body['skin'] ?? null)) {
        if (!in_array($body['skin'], ZHUOJI_SKIN_IDS, true)) respond_json(['error' => '没有这套界面风格'], 400);
        write_setting('ui_skin', $body['skin']); $changes[] = '界面风格 ' . (ZHUOJI_SKIN_NAMES[$body['skin']] ?? $body['skin']); $changed = true;
    }
    if (is_string($body['nativeSkin'] ?? null)) {
        if (!in_array($body['nativeSkin'], ZHUOJI_NATIVE_SKIN_IDS, true)) respond_json(['error' => '没有这套原生界面风格'], 400);
        write_setting('native_skin', $body['nativeSkin']); $changes[] = '原生界面风格 ' . (ZHUOJI_NATIVE_SKIN_NAMES[$body['nativeSkin']] ?? $body['nativeSkin']); $changed = true;
    }
    if (is_string($body['shareStyle'] ?? null)) {
        if (!in_array($body['shareStyle'], ZHUOJI_SHARE_STYLE_IDS, true)) respond_json(['error' => '没有这款分享页风格'], 400);
        write_setting('share_style', $body['shareStyle']); $changes[] = '分享页风格 ' . (ZHUOJI_SHARE_STYLE_NAMES[$body['shareStyle']] ?? $body['shareStyle']); $changed = true;
    }
    if (is_string($body['imageModel'] ?? null)) {
        if (!isset(ZHUOJI_SEEDREAM_MODELS[$body['imageModel']])) respond_json(['error' => '没有这个配图模型'], 400);
        write_setting('ai_image_model', $body['imageModel']); $changes[] = 'AI 配图模型 ' . ZHUOJI_SEEDREAM_MODELS[$body['imageModel']]['label']; $changed = true;
    }
    if (is_bool($body['aiCoverEnabled'] ?? null)) {
        write_setting('ai_cover_enabled', $body['aiCoverEnabled'] ? '1' : '0');
        $changes[] = $body['aiCoverEnabled'] ? '开启 AI 配图' : '停用 AI 配图'; $changed = true;
    }
    if (is_array($body['appUpdate'] ?? null)) {
        $cur = app_update_config();
        $in = $body['appUpdate'];
        $next = $cur;
        foreach (['latest', 'min'] as $k) {
            if (isset($in[$k]) && is_string($in[$k])) {
                $v = trim($in[$k]);
                if (!preg_match('/^\d+(\.\d+){0,3}$/', $v)) respond_json(['error' => ($k === 'latest' ? '最新版本' : '最低版本') . '格式应为 2.0.4'], 400);
                $next[$k] = $v;
            }
        }
        if (array_key_exists('force', $in)) $next['force'] = !empty($in['force']);
        if (isset($in['notes']) && is_array($in['notes'])) {
            $next['notes'] = array_values(array_filter(array_map(fn($n) => trim(str_val($n, 200)), $in['notes']), fn($n) => $n !== ''));
        }
        foreach (['androidUrl', 'iosUrl'] as $k) {
            if (isset($in[$k]) && is_string($in[$k])) {
                $v = trim($in[$k]);
                if ($v !== '' && !preg_match('#^https?://#', $v)) respond_json(['error' => '下载地址必须以 http:// 或 https:// 开头'], 400);
                $next[$k] = $v;
            }
        }
        write_setting('app_update', json_encode($next, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
        $changes[] = '版本更新配置 ' . $next['latest'] . ($next['force'] ? '（强制）' : ''); $changed = true;
    }
    if (is_array($body['limits'] ?? null)) {
        foreach (array_keys(ZHUOJI_LIMIT_DEFAULTS) as $key) {
            $raw = $body['limits'][$key] ?? null;
            if ($raw === null || $raw === '') continue;
            if (!is_numeric($raw)) continue;
            $num = (float)$raw;
            if (!is_finite($num) || $num < 0) continue;
            $value = min((int)floor($num), ZHUOJI_LIMIT_CAPS[$key]);
            write_setting('limit_' . $key, (string)$value);
            $changes[] = $key . ' 上限 ' . ($value ?: '不限'); $changed = true;
        }
        clear_limits_cache();
    }
    if ($changed) audit($me, 'settings.update', '', implode('，', $changes));
    respond_json(array_merge(read_settings(), ['titles' => list_titles(), 'limits' => limits_of(), 'appUpdate' => app_update_config()]));
}

function admin_add_title(array $me): void {
    $body = input_json() ?? [];
    $name = trim(str_val($body['name'] ?? '', 24));
    if ($name === '') respond_json(['error' => '称号要有名字'], 400);
    if (db_one('SELECT id FROM titles WHERE name = ?', [$name])) respond_json(['error' => '这个称号已经有了'], 409);
    db_run('INSERT INTO titles (id, name, admin_only, created_at) VALUES (?,?,?,?)', [new_uuid(), $name, !empty($body['adminOnly']) ? 1 : 0, now_ms()]);
    audit($me, 'title.add', $name, !empty($body['adminOnly']) ? '仅管理员可戴' : '所有人可戴');
    respond_json(['titles' => list_titles()]);
}

function admin_delete_title(array $me, string $id): void {
    $row = db_one('SELECT name FROM titles WHERE id = ?', [$id]);
    if (!$row) respond_json(['error' => '没有这个称号'], 404);
    db_tx(function (PDO $pdo) use ($row, $id) {
        $pdo->prepare('UPDATE users SET title = ? WHERE title = ?')->execute(['', $row['name']]);
        $pdo->prepare('DELETE FROM titles WHERE id = ?')->execute([$id]);
    });
    audit($me, 'title.delete', $row['name']);
    respond_json(['titles' => list_titles()]);
}

function admin_audit_list(): void {
    $rows = db_all('SELECT id, actor_name, action, target, detail, ip, created_at FROM audit_log ORDER BY created_at DESC LIMIT 200');
    foreach ($rows as &$r) $r['created_at'] = (int)$r['created_at'];
    respond_json(['logs' => $rows]);
}

function admin_send_notice(array $user): void {
    $body = input_json() ?? [];
    $title = trim(str_val($body['title'] ?? '', 60));
    $text = trim(str_val($body['body'] ?? '', 600));
    $once = ($body['once'] ?? true) !== false;
    $kind = $once ? 'notice' : 'notice_repeat';
    if ($text === '') respond_json(['error' => '公告内容不能空着'], 400);
    db_tx(function (PDO $pdo) use ($kind, $title, $text, $user) {
        $pdo->exec("UPDATE notifications SET active = 0 WHERE kind IN ('notice','notice_repeat') AND user_id = '' AND active = 1");
        $pdo->prepare('INSERT INTO notifications (id, kind, title, body, user_id, created_by, created_at, active) VALUES (?,?,?,?,?,?,?,1)')
            ->execute([new_notif_id(), $kind, $title, $text, '', $user['id'], now_ms()]);
    });
    audit($user, 'notice.send', '', str_val($text, 120));
    respond_json(['notice' => current_notice()]);
}

function admin_clear_notice(array $me): void {
    db_run("UPDATE notifications SET active = 0 WHERE kind IN ('notice','notice_repeat') AND user_id = '' AND active = 1");
    audit($me, 'notice.clear');
    respond_json(['notice' => null]);
}

function admin_set_site_config(array $user): void {
    $body = input_json() ?? [];
    $raw = (is_array($body['siteConfig'] ?? null) && $body['siteConfig']) ? $body['siteConfig'] : $body;
    $cfg = is_array($raw) ? $raw : [];
    $rec = is_array($cfg['recommend'] ?? null) ? $cfg['recommend'] : [];
    if (!empty($rec['title']) && mb_strlen((string)$rec['title'], 'UTF-8') > 40) respond_json(['error' => '推荐位标题不能超过 40 字'], 400);
    if (!empty($rec['text']) && mb_strlen((string)$rec['text'], 'UTF-8') > 200) respond_json(['error' => '推荐位正文不能超过 200 字'], 400);
    if (($rec['actionType'] ?? '') === 'url' && !empty($rec['actionValue']) && !preg_match('/^https?:\/\//', (string)$rec['actionValue'])) respond_json(['error' => '推荐位跳转链接必须以 http:// 或 https:// 开头'], 400);
    if (isset($rec['startAt']) && $rec['startAt'] !== '' && !is_numeric($rec['startAt'])) respond_json(['error' => '推荐位生效开始时间必须是数字'], 400);
    if (isset($rec['endAt']) && $rec['endAt'] !== '' && !is_numeric($rec['endAt'])) respond_json(['error' => '推荐位生效结束时间必须是数字'], 400);
    $act = is_array($cfg['activity'] ?? null) ? $cfg['activity'] : [];
    if (!empty($act['title']) && mb_strlen((string)$act['title'], 'UTF-8') > 40) respond_json(['error' => '活动标题不能超过 40 字'], 400);
    if (!empty($act['text']) && mb_strlen((string)$act['text'], 'UTF-8') > 200) respond_json(['error' => '活动正文不能超过 200 字'], 400);
    if (!empty($act['buttonText']) && mb_strlen((string)$act['buttonText'], 'UTF-8') > 20) respond_json(['error' => '活动按钮文字不能超过 20 字'], 400);
    if (($act['actionType'] ?? '') === 'url' && !empty($act['actionValue']) && !preg_match('/^https?:\/\//', (string)$act['actionValue'])) respond_json(['error' => '活动跳转链接必须以 http:// 或 https:// 开头'], 400);
    if (isset($act['startAt']) && $act['startAt'] !== '' && !is_numeric($act['startAt'])) respond_json(['error' => '活动生效开始时间必须是数字'], 400);
    if (isset($act['endAt']) && $act['endAt'] !== '' && !is_numeric($act['endAt'])) respond_json(['error' => '活动生效结束时间必须是数字'], 400);

    $now = now_ms();
    $oldRow = db_one("SELECT value FROM settings WHERE `key` = 'site_config'");
    $oldVersion = 0;
    $old = [];
    if ($oldRow) {
        $old = parse_json_val($oldRow['value'], []);
        if (!is_array($old)) $old = [];
        $oldVersion = (int)($old['version'] ?? 0);
    }
    if (array_key_exists('carousel', $cfg) && is_array($cfg['carousel'])) {
        $cfg['carousel'] = plaza_carousel_sanitize($cfg['carousel']);
        write_setting('plaza_carousel', json_encode($cfg['carousel'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    } elseif (is_array($old['carousel'] ?? null)) {
        $cfg['carousel'] = plaza_carousel_sanitize($old['carousel']);
    } else {
        $cfg['carousel'] = plaza_carousel_slides();
    }
    $actStart = !empty($act['startAt']) ? (int)$act['startAt'] : 0;
    $actEnd = !empty($act['endAt']) ? (int)$act['endAt'] : 0;
    $actKeyParts = [
        $act['title'] ?? '', $act['text'] ?? '', $act['buttonText'] ?? '', $act['actionType'] ?? '', $act['actionValue'] ?? '',
        $actStart, $actEnd, (($act['once'] ?? true) === false) ? 'repeat' : 'once',
    ];
    $actKey = implode('|', array_map(fn($v) => trim((string)$v), $actKeyParts));
    $hash = 0x811c9dc5;
    $len = strlen($actKey);
    for ($i = 0; $i < $len; $i++) {
        $hash ^= ord($actKey[$i]);
        $hash = ($hash * 0x01000193) & 0xFFFFFFFF;
    }
    $next = array_merge($cfg, [
        'version' => $oldVersion + 1,
        'updatedAt' => $now,
        'recommend' => array_merge($rec, ['startAt' => !empty($rec['startAt']) ? (int)$rec['startAt'] : 0, 'endAt' => !empty($rec['endAt']) ? (int)$rec['endAt'] : 0]),
        'activity' => array_merge($act, ['id' => 'act-' . base_convert((string)$hash, 10, 36), 'once' => (($act['once'] ?? true) !== false), 'startAt' => $actStart, 'endAt' => $actEnd]),
    ]);
    write_setting('site_config', json_encode($next, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    clear_limits_cache();
    audit($user, 'settings.update', 'site_config', '更新首页运营配置');
    respond_json(['ok' => true, 'siteConfig' => $next]);
}
