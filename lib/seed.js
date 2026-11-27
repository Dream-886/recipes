// 第一次打开时放三道菜，好让人一眼看懂这个本能做什么。可以随手删掉。

const now = Date.now();

export const SEED_RECIPES = [
  {
    id: 'seed-hongshaorou',
    title: '红烧肉',
    servings: '3 人份',
    time: '70 分钟',
    tags: ['荤菜', '家常'],
    ingredients: [
      { name: '五花肉', amount: '500 克' },
      { name: '冰糖', amount: '25 克' },
      { name: '生姜', amount: '4 片' },
      { name: '八角', amount: '2 颗' },
      { name: '桂皮', amount: '1 段' },
      { name: '料酒', amount: '2 勺' },
      { name: '生抽', amount: '2 勺' },
      { name: '老抽', amount: '1 勺' },
    ],
    steps: [
      '五花肉切成 3 厘米见方的块，冷水下锅焯水，撇去浮沫后捞出沥干。',
      '锅中放少许油，下冰糖小火炒至枣红色。',
      '倒入肉块翻炒上色，加入姜片、八角、桂皮炒香。',
      '烹入料酒，加生抽、老抽，倒入没过肉的热水。',
      '大火烧开后转小火焖 50 分钟，最后大火收汁即可。',
    ],
    notes: '炒糖色一定要小火，颜色变枣红就立刻下肉，慢了会发苦。',
  },
  {
    id: 'seed-xilanhua',
    title: '蒜蓉西兰花',
    servings: '2 人份',
    time: '15 分钟',
    tags: ['素菜', '快手'],
    ingredients: [
      { name: '西兰花', amount: '1 颗' },
      { name: '大蒜', amount: '5 瓣' },
      { name: '蚝油', amount: '1 勺' },
      { name: '盐', amount: '适量' },
      { name: '食用油', amount: '2 勺' },
    ],
    steps: [
      '西兰花掰成小朵，用淡盐水泡 5 分钟后冲净。',
      '水烧开加一点盐和油，西兰花焯 40 秒，捞出过凉水沥干。',
      '热锅下油，蒜末小火炒香，倒入西兰花大火翻炒。',
      '加蚝油和盐调味，翻匀出锅。',
    ],
    notes: '焯水时加盐和油，颜色会更绿。',
  },
  {
    id: 'seed-fanqiedanmian',
    title: '番茄鸡蛋面',
    servings: '1 人份',
    time: '20 分钟',
    tags: ['主食', '快手'],
    ingredients: [
      { name: '面条', amount: '200 克' },
      { name: '番茄', amount: '2 个' },
      { name: '鸡蛋', amount: '2 个' },
      { name: '小葱', amount: '2 根' },
      { name: '生抽', amount: '1 勺' },
      { name: '盐', amount: '适量' },
    ],
    steps: [
      '番茄顶部划十字，开水烫一下去皮，切小块。',
      '鸡蛋打散，热锅热油炒至凝固盛出。',
      '锅里留底油，下番茄炒出汁，加生抽和一碗热水煮开。',
      '下面条煮 3 分钟，倒回鸡蛋，加盐调味。',
      '盛碗后撒葱花。',
    ],
    notes: '',
  },
].map((recipe, index) => ({
  ...recipe,
  imageIds: [],
  createdAt: now - index * 60000,
  updatedAt: now - index * 60000,
}));
