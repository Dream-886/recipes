<?php
// 收藏/做过记录、举报、拉黑、意见反馈。
declare(strict_types=1);

function library_favorites_cooklog(array $user, bool $isFav): void {
    $cap = $isFav ? 2000 : 5000;
    $method = request_method();
    if ($method === 'GET') {
        $rows = $isFav
            ? db_all('SELECT recipe_id, created_at FROM favorites WHERE user_id = ? ORDER BY created_at DESC LIMIT 2000', [$user['id']])
            : db_all('SELECT recipe_id, at FROM cook_log WHERE user_id = ? ORDER BY at DESC LIMIT 5000', [$user['id']]);
        $list = array_map(fn($r) => ['id' => $r['recipe_id'], 'at' => (int)($isFav ? $r['created_at'] : $r['at'])], $rows);
        respond_json($isFav ? ['favorites' => $list] : ['cookLog' => $list]);
    }
    if ($method === 'PUT') {
        $gate = throttle('library:' . $user['id'], 200, 600000);
        if (!$gate['ok']) too_many(600);
        $body = input_json();
        if (!is_array($body)) respond_json(['error' => '数据格式不对'], 400);
        if (count($body) > $cap) respond_json(['error' => '记录太多了，先清理一下'], 400);
        $items = [];
        $seen = [];
        foreach ($body as $entry) {
            if (!is_array($entry) || !is_string($entry['id'] ?? null) || $entry['id'] === '') continue;
            $id = str_val($entry['id'], 80);
            $at = (float)($entry['at'] ?? 0) > 0 ? (int)floor((float)$entry['at']) : now_ms();
            $key = $isFav ? $id : ($id . ':' . $at);
            if (isset($seen[$key])) continue;
            $seen[$key] = true;
            $items[] = ['id' => $id, 'at' => $at];
        }
        db_tx(function (PDO $pdo) use ($isFav, $user, $items) {
            $pdo->prepare($isFav ? 'DELETE FROM favorites WHERE user_id = ?' : 'DELETE FROM cook_log WHERE user_id = ?')->execute([$user['id']]);
            if ($isFav) {
                $st = $pdo->prepare('INSERT INTO favorites (user_id, recipe_id, created_at) VALUES (?,?,?)');
                foreach ($items as $item) $st->execute([$user['id'], $item['id'], $item['at']]);
            } else {
                $st = $pdo->prepare('INSERT INTO cook_log (id, user_id, recipe_id, at) VALUES (?,?,?,?)');
                foreach ($items as $item) $st->execute(['cl_' . new_uuid(), $user['id'], $item['id'], $item['at']]);
            }
        });
        respond_json(['ok' => true, 'count' => count($items)]);
    }
    respond_json(['error' => '没有这个接口'], 404);
}

function list_blocks(array $user): void {
    $rows = db_all('SELECT b.blocked_user_id AS userId, u.nick AS nick, u.username AS username, b.created_at AS created_at FROM user_blocks b LEFT JOIN users u ON u.id = b.blocked_user_id WHERE b.user_id = ? ORDER BY b.created_at DESC', [$user['id']]);
    foreach ($rows as &$r) $r['created_at'] = (int)$r['created_at'];
    respond_json(['blocks' => $rows]);
}

function add_block(array $user): void {
    $body = input_json();
    if (!$body) respond_json(['error' => '内容不对'], 400);
    $targetId = trim(str_val($body['userId'] ?? '', 80));
    if ($targetId === '') respond_json(['error' => '要说明拉黑谁'], 400);
    if ($targetId === $user['id']) respond_json(['error' => '不能拉黑自己'], 400);
    if (!db_one('SELECT id FROM users WHERE id = ?', [$targetId])) respond_json(['error' => '没有这个用户'], 404);
    db_run('INSERT IGNORE INTO user_blocks (user_id, blocked_user_id, created_at) VALUES (?,?,?)', [$user['id'], $targetId, now_ms()]);
    audit($user, 'user.block', $targetId, '拉黑作者');
    respond_json(['ok' => true]);
}

function remove_block(array $user, string $targetId): void {
    db_run('DELETE FROM user_blocks WHERE user_id = ? AND blocked_user_id = ?', [$user['id'], $targetId]);
    respond_json(['ok' => true]);
}

function report_recipe(array $user, string $recipeId): void {
    $reasons = ['垃圾广告', '色情低俗', '违法违规', '侵权抄袭', '其他'];
    $body = input_json();
    if (!$body) respond_json(['error' => '内容不对'], 400);
    $reason = trim(str_val($body['reason'] ?? '', 20));
    if (!in_array($reason, $reasons, true)) respond_json(['error' => '请选择举报原因'], 400);
    $detail = trim(str_val($body['detail'] ?? '', 300));
    $recipe = db_one('SELECT id, author_id, title FROM recipes WHERE id = ? AND deleted = 0', [$recipeId]);
    if (!$recipe) respond_json(['error' => '没有这道菜'], 404);
    $dup = db_one('SELECT id FROM content_reports WHERE recipe_id = ? AND reporter_id = ? AND status = 0', [$recipeId, $user['id']]);
    if ($dup) respond_json(['ok' => true, 'duplicate' => true]);
    db_run('INSERT INTO content_reports (id, recipe_id, reporter_id, target_user_id, reason, detail, status, created_at) VALUES (?,?,?,?,?,?,0,?)', [
        'rp_' . new_uuid(), $recipeId, $user['id'], $recipe['author_id'] ?? '', $reason, $detail, now_ms(),
    ]);
    audit($user, 'recipe.report', $recipe['title'] ?? $recipeId, $reason . ($detail !== '' ? '：' . $detail : ''));
    respond_json(['ok' => true]);
}

function report_user(array $user, string $targetId): void {
    if ($targetId === $user['id']) respond_json(['error' => '不能举报自己'], 400);
    $body = input_json() ?? [];
    $reason = trim(str_val($body['reason'] ?? '', 100));
    if ($reason === '') respond_json(['error' => '请填写举报原因'], 400);
    $detail = trim(str_val($body['detail'] ?? '', 300));
    $target = db_one('SELECT id, username, nick FROM users WHERE id = ? AND status = 1', [$targetId]);
    if (!$target) respond_json(['error' => '没有这个用户'], 404);
    $dup = db_one("SELECT id FROM content_reports WHERE target_type = 'user' AND target_user_id = ? AND reporter_id = ? AND status = 0", [$targetId, $user['id']]);
    if ($dup) respond_json(['ok' => true, 'duplicate' => true]);
    $name = trim((string)($target['nick'] ?? '')) !== '' ? (string)$target['nick'] : (string)$target['username'];
    db_run('INSERT INTO content_reports (id, recipe_id, reporter_id, target_user_id, target_type, target_name, reason, detail, status, created_at) VALUES (?,?,?,?,?,?,?,?,0,?)', [
        'rp_' . new_uuid(), '', $user['id'], $targetId, 'user', $name, $reason, $detail, now_ms(),
    ]);
    audit($user, 'user.report', $name, $reason . ($detail !== '' ? '：' . $detail : ''));
    respond_json(['ok' => true]);
}

function admin_list_reports(): void {
    $list = db_all('SELECT r.id, r.recipe_id AS recipeId, r.reporter_id AS reporterId, r.target_user_id AS targetUserId, r.target_type AS targetType, r.target_name AS targetName, r.reply, r.replied_at AS repliedAt, r.reason, r.detail, r.status, r.created_at AS createdAt, r.handled_at AS handledAt, rc.title AS recipeTitle, rc.author_name AS authorName, ru.nick AS reporterNick, ru.username AS reporterUsername FROM content_reports r LEFT JOIN recipes rc ON rc.id = r.recipe_id LEFT JOIN users ru ON ru.id = r.reporter_id ORDER BY r.status ASC, r.created_at DESC LIMIT 200');
    $pending = 0;
    foreach ($list as &$r) {
        $r['status'] = (int)$r['status'];
        $r['createdAt'] = (int)$r['createdAt'];
        $r['handledAt'] = $r['handledAt'] === null ? null : (int)$r['handledAt'];
        $r['repliedAt'] = ($r['repliedAt'] ?? null) === null ? null : (int)$r['repliedAt'];
        $r['targetType'] = ($r['targetType'] ?? '') === 'user' ? 'user' : 'recipe';
        $r['reply'] = (string)($r['reply'] ?? '');
        $r['targetName'] = (string)($r['targetName'] ?? '');
        if ($r['status'] === 0) $pending++;
    }
    respond_json(['reports' => $list, 'pending' => $pending]);
}

function admin_handle_report(array $me, string $id): void {
    $body = input_json() ?? [];
    $action = ($body['action'] ?? '') === 'dismiss' ? 'dismiss' : 'resolve';
    $reply = trim(str_val($body['reply'] ?? '', 500));
    $report = db_one('SELECT * FROM content_reports WHERE id = ?', [$id]);
    if (!$report) respond_json(['error' => '没有这条举报'], 404);
    $now = now_ms();
    $hide = $action === 'resolve' && (($body['hideRecipe'] ?? false) === true) && ($report['recipe_id'] ?? '') !== '';
    db_tx(function (PDO $pdo) use ($id, $action, $now, $me, $hide, $report, $reply) {
        if ($reply !== '') {
            $pdo->prepare('UPDATE content_reports SET status = ?, handled_at = ?, handled_by = ?, reply = ?, replied_at = ? WHERE id = ?')->execute([$action === 'resolve' ? 1 : 2, $now, $me['id'], $reply, $now, $id]);
        } else {
            $pdo->prepare('UPDATE content_reports SET status = ?, handled_at = ?, handled_by = ? WHERE id = ?')->execute([$action === 'resolve' ? 1 : 2, $now, $me['id'], $id]);
        }
        if ($hide) $pdo->prepare('UPDATE recipes SET deleted = 1, updated_at = ? WHERE id = ?')->execute([$now, $report['recipe_id']]);
    });
    $recipe = ($report['recipe_id'] ?? '') !== '' ? db_one('SELECT title, author_id FROM recipes WHERE id = ?', [$report['recipe_id']]) : null;
    if ($hide && $recipe && ($recipe['author_id'] ?? '') !== '') {
        notify_user($recipe['author_id'], 'account', '菜谱已被隐藏', '你的菜谱「' . ($recipe['title'] ?? '') . '」因被举报经管理员核实后已隐藏，如有疑问请联系管理员。');
    }
    if ($reply !== '' && ($report['reporter_id'] ?? '') !== '') {
        // 举报回复只发给举报人 A；被举报人 B 不收到这条回复。
        remove_notification($report['reporter_id'], 'account', 'report|' . $id);
        notify_user($report['reporter_id'], 'account', '举报处理回复', $reply, 'report|' . $id);
    }
    $target = ($report['target_type'] ?? '') === 'user' ? (($report['target_name'] ?? '') ?: '用户') : (($recipe['title'] ?? $report['recipe_id'] ?? '') ?: '菜谱');
    audit($me, $hide ? 'recipe.hide' : ($action === 'resolve' ? 'report.resolve' : 'report.dismiss'), $target, '处理举报：' . $report['reason'] . ($reply !== '' ? '；回复：' . str_val($reply, 80) : ''));
    respond_json(['ok' => true]);
}

function submit_feedback(array $user): void {
    $body = input_json() ?? [];
    $content = trim(str_val($body['content'] ?? '', 2000));
    if ($content === '') respond_json(['error' => '反馈内容不能为空'], 400);
    $gate = throttle('feedback:' . $user['id'], 20, 3600000);
    if (!$gate['ok']) too_many(3600);
    $id = 'fb_' . new_uuid();
    db_run('INSERT INTO feedbacks (id, user_id, content, status, created_at) VALUES (?,?,?,0,?)', [$id, $user['id'], $content, now_ms()]);
    audit($user, 'feedback.submit', str_val($content, 40));
    respond_json(['ok' => true, 'id' => $id]);
}

function admin_list_feedback(): void {
    $rows = db_all('SELECT f.id, f.user_id AS userId, f.content, f.reply, f.replied_at AS repliedAt, f.status, f.created_at AS createdAt, f.handled_at AS handledAt, u.nick AS userNick, u.username AS username, u.avatar AS avatar FROM feedbacks f LEFT JOIN users u ON u.id = f.user_id ORDER BY f.status ASC, f.created_at DESC LIMIT 200');
    foreach ($rows as &$r) {
        $r['status'] = (int)$r['status'];
        $r['createdAt'] = (int)$r['createdAt'];
        $r['handledAt'] = $r['handledAt'] === null ? null : (int)$r['handledAt'];
        $r['repliedAt'] = ($r['repliedAt'] ?? null) === null ? null : (int)$r['repliedAt'];
        $r['reply'] = (string)($r['reply'] ?? '');
    }
    respond_json(['list' => $rows]);
}

function admin_handle_feedback(array $me, string $id): void {
    $row = db_one('SELECT * FROM feedbacks WHERE id = ?', [$id]);
    if (!$row) respond_json(['error' => '没有这条反馈'], 404);
    if (request_method() === 'DELETE') {
        db_run('DELETE FROM feedbacks WHERE id = ?', [$id]);
        audit($me, 'feedback.delete', str_val($row['content'], 40));
        respond_json(['ok' => true]);
    }
    $body = input_json() ?? [];
    $status = ((int)($body['status'] ?? 0)) === 1 ? 1 : 0;
    $reply = trim(str_val($body['reply'] ?? '', 1000));
    $now = now_ms();
    if ($reply !== '') {
        $status = 1;
        db_run('UPDATE feedbacks SET status = ?, handled_at = ?, handled_by = ?, reply = ?, replied_at = ? WHERE id = ?', [$status, $now, $me['id'], $reply, $now, $id]);
        if (($row['user_id'] ?? '') !== '') {
            // 反馈回复只发给反馈提交人 A。
            remove_notification($row['user_id'], 'account', 'feedback|' . $id);
            notify_user($row['user_id'], 'account', '意见反馈回复', $reply, 'feedback|' . $id);
        }
    } else {
        db_run('UPDATE feedbacks SET status = ?, handled_at = ?, handled_by = ? WHERE id = ?', [$status, $now, $me['id'], $id]);
    }
    audit($me, 'feedback.handle', str_val($row['content'], 40), $reply !== '' ? '回复：' . str_val($reply, 80) : ($status === 1 ? '标为已处理' : '恢复未处理'));
    respond_json(['ok' => true]);
}

// ── 社交：关注 / 粉丝 / 获赞 / 个人主页 ──────────────────────
function social_counts(string $uid): array {
    $row = db_one(
        'SELECT
            (SELECT COUNT(*) FROM recipes WHERE author_id = ? AND deleted = 0) AS recipes,
            (SELECT COUNT(*) FROM recipe_likes rl JOIN recipes r ON r.id = rl.recipe_id WHERE r.author_id = ? AND r.deleted = 0) AS likes,
            (SELECT COUNT(*) FROM user_follows WHERE following_id = ?) AS followers,
            (SELECT COUNT(*) FROM user_follows WHERE follower_id = ?) AS following',
        [$uid, $uid, $uid, $uid]
    );
    return [
        'recipes' => (int)($row['recipes'] ?? 0),
        'likes' => (int)($row['likes'] ?? 0),
        'followers' => (int)($row['followers'] ?? 0),
        'following' => (int)($row['following'] ?? 0),
    ];
}

function social_public_profile(array $target, array $viewer): array {
    $counts = social_counts($target['id']);
    $isMe = $target['id'] === $viewer['id'];
    $isFollowing = $isMe ? false : (bool)db_one('SELECT 1 AS ok FROM user_follows WHERE follower_id = ? AND following_id = ?', [$viewer['id'], $target['id']]);
    return array_merge(public_user($target), $counts, ['isFollowing' => $isFollowing, 'isMe' => $isMe]);
}

function user_profile_get(array $viewer, string $targetId): void {
    $target = db_one('SELECT * FROM users WHERE id = ? AND status = 1', [$targetId]);
    if (!$target) respond_json(['error' => '没有这个用户'], 404);
    $user = social_public_profile($target, $viewer);
    $rows = db_all(
        'SELECT r.*, (SELECT COUNT(*) FROM recipe_likes rl WHERE rl.recipe_id = r.id) AS likes, EXISTS(SELECT 1 FROM recipe_likes rl2 WHERE rl2.recipe_id = r.id AND rl2.user_id = ?) AS liked FROM recipes r WHERE r.author_id = ? AND r.deleted = 0 ORDER BY r.updated_at DESC LIMIT 200',
        [$viewer['id'], $targetId]
    );
    respond_json(['user' => $user, 'recipes' => array_map('to_recipe', $rows)]);
}

function user_follow_toggle(array $viewer, string $targetId): void {
    if ($targetId === $viewer['id']) respond_json(['error' => '不能关注自己'], 400);
    $target = db_one('SELECT id FROM users WHERE id = ? AND status = 1', [$targetId]);
    if (!$target) respond_json(['error' => '没有这个用户'], 404);
    $exists = db_one('SELECT 1 AS ok FROM user_follows WHERE follower_id = ? AND following_id = ?', [$viewer['id'], $targetId]);
    if ($exists) {
        db_run('DELETE FROM user_follows WHERE follower_id = ? AND following_id = ?', [$viewer['id'], $targetId]);
        $following = false;
        remove_notification($targetId, 'follow', 'follow|' . $viewer['id']);
    } else {
        db_run('INSERT IGNORE INTO user_follows (follower_id, following_id, created_at) VALUES (?,?,?)', [$viewer['id'], $targetId, now_ms()]);
        $following = true;
        remove_notification($targetId, 'follow', 'follow|' . $viewer['id']);
        $actor = public_user($viewer);
        notify_user($targetId, 'follow', '新的关注', $actor['nick'] . ' 关注了你', 'follow|' . $viewer['id']);
    }
    audit($viewer, $following ? 'user.follow' : 'user.unfollow', $targetId);
    $followers = (int)(db_one('SELECT COUNT(*) AS n FROM user_follows WHERE following_id = ?', [$targetId])['n'] ?? 0);
    respond_json(['following' => $following, 'followers' => $followers]);
}

function user_people_list(array $viewer, string $targetId, bool $followers): void {
    $target = db_one('SELECT id FROM users WHERE id = ? AND status = 1', [$targetId]);
    if (!$target) respond_json(['error' => '没有这个用户'], 404);
    if ($followers) {
        $rows = db_all(
            'SELECT u.* FROM user_follows f JOIN users u ON u.id = f.follower_id WHERE f.following_id = ? AND u.status = 1 ORDER BY f.created_at DESC LIMIT 200',
            [$targetId]
        );
    } else {
        $rows = db_all(
            'SELECT u.* FROM user_follows f JOIN users u ON u.id = f.following_id WHERE f.follower_id = ? AND u.status = 1 ORDER BY f.created_at DESC LIMIT 200',
            [$targetId]
        );
    }
    $list = [];
    foreach ($rows as $row) {
        $item = public_user($row);
        $item['isFollowing'] = $row['id'] === $viewer['id'] ? false : (bool)db_one('SELECT 1 AS ok FROM user_follows WHERE follower_id = ? AND following_id = ?', [$viewer['id'], $row['id']]);
        $list[] = $item;
    }
    respond_json(['list' => $list, 'total' => count($list)]);
}

function recipe_like_toggle(array $viewer, string $recipeId): void {
    $recipe = db_one('SELECT id, author_id, title FROM recipes WHERE id = ? AND deleted = 0', [$recipeId]);
    if (!$recipe) respond_json(['error' => '没有这道菜'], 404);
    $exists = db_one('SELECT 1 AS ok FROM recipe_likes WHERE user_id = ? AND recipe_id = ?', [$viewer['id'], $recipeId]);
    $ref = 'like|' . $recipeId . '|' . $viewer['id'];
    if ($exists) {
        db_run('DELETE FROM recipe_likes WHERE user_id = ? AND recipe_id = ?', [$viewer['id'], $recipeId]);
        $liked = false;
        remove_notification($recipe['author_id'], 'like', $ref);
    } else {
        db_run('INSERT IGNORE INTO recipe_likes (user_id, recipe_id, created_at) VALUES (?,?,?)', [$viewer['id'], $recipeId, now_ms()]);
        $liked = true;
        if ($recipe['author_id'] !== $viewer['id']) {
            remove_notification($recipe['author_id'], 'like', $ref);
            $actor = public_user($viewer);
            notify_user($recipe['author_id'], 'like', '收到新的点赞', $actor['nick'] . ' 赞了你的菜谱《' . $recipe['title'] . '》', $ref);
        }
    }
    $likes = (int)(db_one('SELECT COUNT(*) AS n FROM recipe_likes WHERE recipe_id = ?', [$recipeId])['n'] ?? 0);
    respond_json(['liked' => $liked, 'likes' => $likes]);
}

// 后台把公告 / 轮播活动推送给所有用户（写入全员通知中心）。
function admin_push_notice(array $me): void {
    $body = input_json() ?? [];
    $title = trim(str_val($body['title'] ?? '', 60));
    $text = trim(str_val($body['body'] ?? '', 600));
    if ($text === '' || $title === '') {
        $cur = current_notice();
        if ($cur) {
            if ($title === '') $title = (string)($cur['title'] ?? '');
            if ($text === '') $text = (string)($cur['body'] ?? '');
        }
    }
    if ($text === '') respond_json(['error' => '公告内容不能空着'], 400);
    $kind = 'notice';
    db_tx(function (PDO $pdo) use ($kind, $title, $text, $me) {
        $pdo->exec("UPDATE notifications SET active = 0 WHERE kind IN ('notice','notice_repeat') AND user_id = '' AND active = 1");
        $pdo->prepare('INSERT INTO notifications (id, kind, title, body, user_id, created_by, created_at, active, ref_id) VALUES (?,?,?,?,?,?,?,1,?)')
            ->execute([new_notif_id(), $kind, $title, $text, '', $me['id'], now_ms(), 'notice_push|' . now_ms()]);
    });
    audit($me, 'notice.push', '', str_val($text, 120));
    respond_json(['ok' => true, 'notice' => current_notice()]);
}

function admin_push_carousel(array $me): void {
    $body = input_json() ?? [];
    $id = trim(str_val($body['id'] ?? '', 60));
    $slides = plaza_carousel_slides();
    $slide = null;
    foreach ($slides as $item) {
        if (($item['id'] ?? '') === $id) { $slide = $item; break; }
    }
    if (!$slide) respond_json(['error' => '没有这张轮播图'], 404);
    $title = trim((string)($slide['title'] ?? ''));
    if ($title === '') $title = trim((string)($slide['tag'] ?? ''));
    if ($title === '') $title = '广场新活动';
    $bodyText = trim((string)($slide['content'] ?? ''));
    if ($bodyText === '') $bodyText = trim((string)($slide['subtitle'] ?? ''));
    if ($bodyText === '') $bodyText = '点击广场轮播查看活动介绍';
    db_run('INSERT INTO notifications (id, kind, title, body, user_id, created_by, created_at, active, ref_id) VALUES (?,?,?,?,?,?,?,1,?)', [
        new_notif_id(), 'activity', '活动推送：' . $title, $bodyText, '', $me['id'], now_ms(), 'activity|' . $id . '|' . now_ms(),
    ]);
    audit($me, 'carousel.push', $title, '推送给所有用户');
    respond_json(['ok' => true]);
}
