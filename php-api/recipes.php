<?php
// 菜谱、照片上传/读取。
declare(strict_types=1);

function to_recipe(array $row): array {
    return [
        'id' => $row['id'],
        'title' => $row['title'],
        'ingredients' => recipe_normalize_ingredients(parse_json_val($row['ingredients'], [])),
        'steps' => parse_json_val($row['steps'], []),
        'tags' => parse_json_val($row['tags'], []),
        'notes' => $row['notes'] ?? '',
        'servings' => $row['servings'] ?? '',
        'time' => $row['time'] ?? '',
        'imageIds' => parse_json_val($row['image_ids'], []),
        'aiCover' => $row['ai_cover'] ?? '',
        'source' => $row['source'] ?? '',
        'sourceUrl' => $row['source_url'] ?? '',
        'license' => $row['license'] ?? '',
        'createdAt' => (int)$row['created_at'],
        'updatedAt' => (int)$row['updated_at'],
        'authorId' => $row['author_id'] ?? '',
        'authorName' => $row['author_name'] ?? '',
        'fromId' => $row['from_id'] ?? '',
        'fromName' => $row['from_name'] ?? '',
        'likes' => (int)($row['likes'] ?? 0),
        'liked' => !empty($row['liked']),
    ];
}

function recipe_row_for_user(string $id, string $viewerId): ?array {
    return db_one(
        'SELECT r.*, (SELECT COUNT(*) FROM recipe_likes rl WHERE rl.recipe_id = r.id) AS likes, EXISTS(SELECT 1 FROM recipe_likes rl2 WHERE rl2.recipe_id = r.id AND rl2.user_id = ?) AS liked FROM recipes r WHERE r.id = ? AND r.deleted = 0',
        [$viewerId, $id]
    );
}

function list_recipes(array $user): void {
    $since = (int)($_GET['since'] ?? 0);
    $base = 'SELECT r.*, (SELECT COUNT(*) FROM recipe_likes rl WHERE rl.recipe_id = r.id) AS likes, EXISTS(SELECT 1 FROM recipe_likes rl2 WHERE rl2.recipe_id = r.id AND rl2.user_id = ?) AS liked FROM recipes r WHERE r.deleted = 0';
    if ($since > 0) {
        $rows = db_all($base . ' AND r.updated_at > ? ORDER BY r.updated_at DESC LIMIT 500', [$user['id'], $since]);
    } else {
        $rows = db_all($base . ' ORDER BY r.updated_at DESC LIMIT 500', [$user['id']]);
    }
    $blocks = db_all('SELECT blocked_user_id FROM user_blocks WHERE user_id = ?', [$user['id']]);
    $hidden = [];
    foreach ($blocks as $b) $hidden[$b['blocked_user_id']] = true;
    if ($hidden) $rows = array_values(array_filter($rows, fn($r) => !isset($hidden[$r['author_id'] ?? ''])));
    respond_json(['recipes' => array_map('to_recipe', $rows)]);
}


const RECIPE_CATEGORY_TAGS = ['热菜','凉菜','面点','小吃','甜点','西餐','汤羹','饮品','酱料','半成品'];

function recipe_normalize_tags($tags, string $title, array $ingredients = [], array $steps = []): array {
    if (is_array($tags)) {
        foreach ($tags as $t) {
            $v = is_string($t) ? trim($t) : '';
            if ($v === '酱料半成品') return ['酱料'];
            if (in_array($v, RECIPE_CATEGORY_TAGS, true)) return [$v];
        }
    }
    $t = trim($title);
    $rules = [
        ['半成品', '/速冻|半成品|空气炸锅鸡翅中|空气炸锅羊排|懒人蛋挞|炸薯条/u'],
        ['酱料', '/料汁|酱汁|沙拉汁|蘸料|调味汁|糖浆|草莓酱|糖醋汁|炒糖色|油泼辣子|蒜香酱油|烧烤料|拌饭酱|黑胡椒酱|火锅底料|^葱油$/u'],
        ['饮品', '/茶|咖啡|冰沙|柠檬水|酸梅汤|凉茶|莫吉托|金菲士|金汤力|特调|汁水|拉西|醪糟|可乐桶|杨枝甘露|酒酿|长岛冰茶|B52|奶茶/u'],
        ['甜点', '/蛋糕|饼干|蛋挞|提拉米苏|冰淇淋|奶冻|雪媚娘|龟苓膏|司康|面包|雪花酥|铜锣烧|甜糕|反沙芋头|炸鲜奶|糖油粑粑|汤圆|芋泥|巧克力|布丁|泡芙|奶昔/u'],
        ['西餐', '/意大利面|意面|披萨|牛排|三明治|汉堡|吐司|沙拉|罗宋汤|奶油蘑菇汤|北非蛋|意式|法式|美式|英式|俄式|芝士焗|焗饭|猪排|帕尼尼|华夫/u'],
        ['小吃', '/凉皮|凉粉|冰粉|酸辣蕨根粉|醪糟小汤圆|蛋煎糍粑|糖油粑粑|驴打滚|炸薯条|卤鸭头|卤鹌鹑|卤味|五福罗汉肚|熟食卤味|泡菜|铜锣烧|反沙芋头|拔丝土豆|椒盐玉米|炸洋葱花|炸鲜奶|小酥肉|鸭脖/u'],
        ['凉菜', '/凉拌|口水鸡|白切鸡|豉油鸡|醉蟹|皮蛋豆腐|老醋花生|话梅.*番茄|泡菜|藤椒鸭舌|酸辣柠檬鸭掌|麻辣鸭四宝|冷吃牛肉|麻辣牛肉|酱板鸭|五福罗汉肚|卤鸭头|卤鹌鹑|卤味|呛血蛤|秋葵|柠檬凤爪|柠檬风爪|虎皮青椒|乾隆白菜|芥末|冰爽话梅|油醋|捞汁|海蜇/u'],
        ['汤羹', '/汤|羹|粥/u'],
        ['面点', '/面|饭|粉|米|饼|饺|馄饨|云吞|包子|花卷|馒头|烧卖|烧麦|面包|吐司|燕麦|玉米|年糕|糍粑|汤圆|糯米|河粉|粉丝|粉条|薯条|油条/u'],
    ];
    foreach ($rules as $rule) {
        if ($t !== '' && preg_match($rule[1], $t)) return [$rule[0]];
    }
    return ['热菜'];
}


const RECIPE_INGREDIENT_GROUPS = ['原料','辅料','调料'];

/** 按食材名称自动归类到 原料 / 辅料 / 调料。 */
function recipe_ingredient_group(string $name): string {
    $n = preg_replace('/\s+/u', '', trim($name));
    if ($n === null || $n === '') return '调料';
    $seasonExact = ['盐','精盐','细盐','海盐','糖','白糖','砂糖','绵白糖','冰糖','红糖','糖粉',
        '味精','鸡精','鸡粉','鸡汁','味精鸡精','淀粉','生粉','芡粉','水淀粉','嫩肉粉','小苏打','泡打粉','碱面',
        '料酒','黄酒','花雕酒','米酒','啤酒','白酒',
        '生抽','老抽','酱油','味极鲜','蒸鱼豉油','美极鲜','辣鲜露','蚝油','鲍汁',
        '醋','陈醋','白醋','米醋','香醋',
        '豆瓣酱','郫县豆瓣','豆瓣','豆豉','甜面酱','黄豆酱','面酱','腐乳','南乳汁','老干妈','火锅底料','底料','香水鱼料',
        '剁椒','泡椒','泡姜','野山椒','酸辣椒','剁辣椒','辣椒酱','番茄酱','沙拉酱','蛋黄酱','芥末','蜂蜜','麦芽糖','糖浆','炼乳',
        '芝麻','白芝麻','黑芝麻','花生酱','芝麻酱','花椒','麻椒','花椒面','花椒粉','花椒油','藤椒油','香油','芝麻油','红油','辣椒油',
        '辣椒面','辣椒粉','刀口辣椒面','刀口辣椒','干辣椒','辣椒节','辣椒段','胡椒粉','胡椒','五香粉','十三香','孜然','咖喱','大料',
        '八角','桂皮','香叶','草果','丁香','小茴香','甘草','陈皮','白扣','白蔻','砂仁','香砂','草蔻','肉蔻',
        '色拉油','菜籽油','花生油','食用油','玉米油','大豆油','橄榄油','猪油','牛油','鸡油','葱油','蒜油',
        '水','清水','开水','热水','温水','凉白开','高汤','鸡汤','骨汤','原汤','矿泉水',
    ];
    if (in_array($n, $seasonExact, true)) return '调料';
    $last = mb_substr($n, -1);
    if (in_array($last, ['油','酱','醋','盐','糖','精','酒'], true)) return '调料';
    foreach (['花椒','胡椒','辣椒面','辣椒粉','干辣椒','刀口辣椒','豆瓣','豆豉','孜然','咖喱','五香粉','十三香','八角','桂皮','香叶','草果','丁香','小茴香','陈皮','甘草','砂仁','白蔻','白扣','淀粉','生粉','芡粉','嫩肉粉','小苏打','泡打粉','腐乳','南乳','芥末','蜂蜜','炼乳','火锅底料','底料','老干妈','蒸鱼豉油','蚝油','生抽','老抽','味极鲜','美极鲜','鸡精','味精','芝麻'] as $kw) {
        if (strpos($n, $kw) !== false) return '调料';
    }
    $auxExact = ['葱','小葱','大葱','香葱','洋葱','葱花','葱段','葱白','葱结','姜','生姜','老姜','姜片','姜丝','姜末','姜沫','姜蓉','姜泥',
        '蒜','大蒜','蒜瓣','蒜片','蒜末','蒜沫','蒜蓉','蒜泥','蒜籽','香菜','芫荽','芹菜','香芹','西芹','青蒜','蒜苗','蒜苔','蒜薹',
        '豆芽','绿豆芽','黄豆芽','酸菜','泡菜','榨菜','雪菜','梅干菜','咸菜',
        '青椒','红椒','尖椒','线椒','杭椒','螺丝椒','二荆条','美人椒','小米辣','小米椒','彩椒','甜椒','灯笼椒',
        '胡萝卜','白萝卜','青萝卜','萝卜','木耳','黑木耳','香菇','金针菇','杏鲍菇','平菇','蘑菇','口蘑','海鲜菇','茶树菇','笋','冬笋','春笋','莴笋','芦笋','青笋',
        '花生','花生米','腰果','核桃','坚果','柠檬','薄荷','九层塔','罗勒','香茅',
        '肉末','肉沫','肉馅','肉糜','猪肉末','猪肉沫','牛肉末','牛肉沫','虾米','虾皮','火腿','培根'];
    if (in_array($n, $auxExact, true)) return '辅料';
    foreach (['葱','姜','蒜','香菜','芫荽','芹菜','洋葱','青蒜','蒜苗','蒜苔','蒜薹','豆芽','酸菜','泡菜','雪菜','榨菜','梅干菜','花生','腰果','木耳','香菇','蘑菇','金针菇','杏鲍菇','胡萝卜','青椒','红椒','尖椒','线椒','杭椒','螺丝椒','彩椒','甜椒','小米辣','小米椒','柠檬','薄荷','香茅'] as $kw) {
        if (strpos($n, $kw) !== false) return '辅料';
    }
    if (preg_match('/肉(末|沫|馅|糜)/u', $n)) return '辅料';
    if (preg_match('/(青|红|尖|线|杭|螺丝|彩|甜)椒/u', $n)) return '辅料';
    return '原料';
}

/** 给食材补全分组并保证至少有一项「原料」；已带合法分组的保留用户选择。 */
function recipe_normalize_ingredients($items): array {
    $out = [];
    if (!is_array($items)) return $out;
    $hasMain = false;
    $firstNonSeasoning = -1;
    foreach ($items as $item) {
        if (!is_array($item)) continue;
        $name = trim((string)($item['name'] ?? ''));
        $amount = trim((string)($item['amount'] ?? ''));
        $group = trim((string)($item['group'] ?? ''));
        if (!in_array($group, RECIPE_INGREDIENT_GROUPS, true)) {
            $group = $name === '' ? '调料' : recipe_ingredient_group($name);
        }
        if ($name !== '' && $group === '原料') $hasMain = true;
        if ($name !== '' && $group !== '调料' && $firstNonSeasoning < 0) $firstNonSeasoning = count($out);
        $out[] = ['name' => $name, 'amount' => $amount, 'group' => $group];
    }
    if (!$hasMain) {
        $promote = $firstNonSeasoning;
        if ($promote < 0) {
            foreach ($out as $i => $it) {
                if ($it['name'] !== '') { $promote = $i; break; }
            }
        }
        if ($promote >= 0) $out[$promote]['group'] = '原料';
    }
    return $out;
}

function save_recipe(array $user, ?string $pathId = null): void {
    $body = input_json();
    if (!$body) respond_json(['error' => '内容不是合法的菜谱'], 400);
    $id = str_val($pathId ?: ($body['id'] ?? ''), 80);
    if ($id === '') $id = new_uuid();
    $existing = db_one('SELECT author_id FROM recipes WHERE id = ?', [$id]);
    if ($existing && ($existing['author_id'] ?? '') !== '' && $existing['author_id'] !== $user['id']) {
        respond_json(['error' => '这是别人加的菜谱，只有作者能改'], 403);
    }
    $title = str_val($body['title'] ?? '', ZHUOJI_MAX_TITLE) ?: '未命名菜谱';
    $now = now_ms();
    $createdAt = (int)($body['createdAt'] ?? 0) ?: $now;
    $imageIds = is_array($body['imageIds'] ?? null) ? array_slice($body['imageIds'], 0, 12) : [];
    $steps = is_array($body['steps'] ?? null) ? $body['steps'] : [];
    $isCopy = !empty($body['copyOf']);
    $fromId = $isCopy ? str_val($body['copyOf'], 80) : str_val($body['fromId'] ?? '', 80);
    $fromName = str_val($body['fromName'] ?? '', 40);
    $copiedCover = '';
    if ($isCopy && $fromId !== '') {
        $source = db_one('SELECT image_ids, ai_cover FROM recipes WHERE id = ?', [$fromId]);
        if ($source) {
            if (!$imageIds) {
                $sourceImages = parse_json_val($source['image_ids'], []);
                if (is_array($sourceImages)) $imageIds = array_slice($sourceImages, 0, 12);
            }
            $rawCover = (string)($source['ai_cover'] ?? '');
            if (preg_match('/\/api\/photos\/([a-zA-Z0-9]+)/', $rawCover, $m)) $copiedCover = request_origin_url() . '/api/photos/' . $m[1];
            elseif (preg_match('/^https?:\/\//', $rawCover)) $copiedCover = $rawCover;
        }
    }
    if ($copiedCover === '' && $isCopy) {
        $bodyCover = str_val($body['aiCover'] ?? '', 500);
        if (preg_match('/\/api\/photos\/([a-zA-Z0-9]+)/', $bodyCover, $m)) $copiedCover = request_origin_url() . '/api/photos/' . $m[1];
        elseif (preg_match('/^https?:\/\//', $bodyCover)) $copiedCover = $bodyCover;
    }
    $ingredients = json_encode(recipe_normalize_ingredients(is_array($body['ingredients'] ?? null) ? $body['ingredients'] : []), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $stepsJson = json_encode($steps, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $tagsJson = json_encode(recipe_normalize_tags($body['tags'] ?? [], $title, is_array($body['ingredients'] ?? null) ? $body['ingredients'] : [], $steps), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $imagesJson = json_encode($imageIds, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    db_run(
        'INSERT INTO recipes (id, title, ingredients, steps, tags, notes, servings, `time`, image_ids, created_at, updated_at, contributor, deleted, author_id, author_name, from_id, from_name) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,0,?,?,?,?)
         ON DUPLICATE KEY UPDATE title=VALUES(title), ingredients=VALUES(ingredients), steps=VALUES(steps), tags=VALUES(tags), notes=VALUES(notes), servings=VALUES(servings), `time`=VALUES(`time`), image_ids=VALUES(image_ids), updated_at=VALUES(updated_at), deleted=0, author_id=VALUES(author_id), author_name=VALUES(author_name), from_id=VALUES(from_id), from_name=VALUES(from_name)',
        [$id, $title, $ingredients, $stepsJson, $tagsJson, str_val($body['notes'] ?? '', 8000), str_val($body['servings'] ?? '', 40), str_val($body['time'] ?? '', 40), $imagesJson, $createdAt, $now, $user['nick'], $user['id'], $user['nick'], $fromId, $fromName]
    );
    if ($isCopy && $copiedCover !== '') {
        db_run('UPDATE recipes SET ai_cover = ? WHERE id = ?', [$copiedCover, $id]);
    }
    if (!$existing && !$isCopy) {
        $gain = ZHUOJI_POINTS['recipe'];
        if ($imageIds && count($steps) >= 3) $gain += ZHUOJI_POINTS['rich'];
        award($user['id'], $gain, 'recipe', $id);
    }
    audit($user, $existing ? 'recipe.edit' : ($isCopy ? 'recipe.copy' : 'recipe.add'), $title);
    $row = recipe_row_for_user($id, $user['id']) ?? db_one('SELECT * FROM recipes WHERE id = ?', [$id]);
    respond_json(['recipe' => to_recipe($row)]);
}

function delete_recipe(array $user, string $id): void {
    $row = db_one('SELECT author_id FROM recipes WHERE id = ?', [$id]);
    if (!$row) respond_json(['error' => '没有这道菜'], 404);
    if (($row['author_id'] ?? '') !== '' && $row['author_id'] !== $user['id']) respond_json(['error' => '只有作者能删'], 403);
    $title = db_one('SELECT title FROM recipes WHERE id = ?', [$id]);
    db_run('UPDATE recipes SET deleted = 1, updated_at = ? WHERE id = ?', [now_ms(), $id]);
    audit($user, 'recipe.delete', $title['title'] ?? $id);
    respond_json(['ok' => true]);
}

function new_photo_key(): string {
    return bin2hex(random_bytes(9));
}

function store_photo_chunks(PDO $pdo, string $key, string $variant, string $type, string $bytes, ?int $created = null): int {
    $total = (int)ceil(strlen($bytes) / ZHUOJI_CHUNK);
    $created = $created ?? now_ms();
    $pdo->prepare('INSERT INTO photo_meta (`key`, variant, type, size, chunks, created) VALUES (?,?,?,?,?,?)')
        ->execute([$key, $variant, $type, strlen($bytes), $total, $created]);
    $st = $pdo->prepare('INSERT INTO photo_chunks (`key`, variant, idx, data) VALUES (?,?,?,?)');
    for ($i = 0; $i < $total; $i++) {
        $st->execute([$key, $variant, $i, substr($bytes, $i * ZHUOJI_CHUNK, ZHUOJI_CHUNK)]);
    }
    return $total;
}

function upload_photo(array $user): void {
    $limits = limits_of();
    $gate = throttle('photo:' . $user['id'], (int)$limits['photo'], ZHUOJI_LIMIT_WINDOWS['photo']);
    if (!$gate['ok']) respond_json(['error' => '传得太频繁了，歇一会儿再试'], 429);
    $variant = ($_GET['k'] ?? '') === 'thumb' ? 'thumb' : 'full';
    $len = (int)request_header('content-length');
    if ($len > ZHUOJI_MAX_BODY) respond_json(['error' => '图片太大了（上限 4MB）'], 413);
    $bytes = file_get_contents('php://input');
    if ($bytes === false) $bytes = '';
    if (strlen($bytes) === 0) respond_json(['error' => '空图片'], 400);
    if (strlen($bytes) > ZHUOJI_MAX_BODY) respond_json(['error' => '图片太大了（上限 4MB）'], 413);
    $key = preg_replace('/[^a-zA-Z0-9]/', '', (string)($_GET['key'] ?? ''));
    $key = substr($key, 0, 40);
    if ($key === '') $key = new_photo_key();
    $type = request_header('content-type') ?: 'image/jpeg';
    db_tx(function (PDO $pdo) use ($key, $variant, $type, $bytes) {
        store_photo_chunks($pdo, $key, $variant, $type, $bytes);
    });
    respond_json(['key' => $key, 'url' => request_origin_url() . '/api/photos/' . $key]);
}

function serve_photo(string $key, string $wanted): void {
    $variant = $wanted === 'thumb' ? 'thumb' : 'full';
    $meta = db_one('SELECT type, size FROM photo_meta WHERE `key` = ? AND variant = ?', [$key, $variant]);
    if (!$meta && $variant === 'thumb') {
        $variant = 'full';
        $meta = db_one('SELECT type, size FROM photo_meta WHERE `key` = ? AND variant = ?', [$key, $variant]);
    }
    if (!$meta) respond_json(['error' => 'not found'], 404);
    $rows = db_all('SELECT data FROM photo_chunks WHERE `key` = ? AND variant = ? ORDER BY idx ASC', [$key, $variant]);
    $out = '';
    foreach ($rows as $row) $out .= $row['data'];
    http_response_code(200);
    header('content-type: ' . ($meta['type'] ?: 'image/jpeg'));
    header('content-length: ' . strlen($out));
    header('cache-control: public, max-age=31536000, immutable');
    header('etag: "' . $key . '-' . $variant . '-' . strlen($out) . '"');
    echo $out;
    exit;
}