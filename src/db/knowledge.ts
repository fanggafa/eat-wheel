/**
 * 食材表：三级分类（大类 → 小分类 → 具体食材）。
 *
 * 为什么是三级：食材页要同时容纳「想吃肉还是想吃菜」和「就想吃虾」两种想法。
 * 早先只有 8 个分组、90 种食材，一屏塞完，找虾得在「水产」里逐条扫，
 * 而且「猪肝」「牛腩」这类词根本没有位置 —— 只能笼统记成「猪肉」「牛肉」，
 * 于是「菠菜猪肝汤」的食材被记成「菠菜/猪肉」，分类里自然只剩猪肉。
 *
 * 现在按「大类 → 小分类 → 食材」拆开：
 *   - 大类（肉禽/水产/蔬菜/蛋奶/主食/水果）**必须与 INGREDIENT_TAGS 同名**。
 *     候选池按大类分桶，两边名字一旦不一致，那一整类菜就会掉进「其他」——
 *     早先的「菌菇」「豆制品」就是这样消失的（已并入蔬菜）。
 *   - 小分类只用于食材页左栏，按厨房里真实的叫法切分（猪牛羊、鱼虾贝、叶菜根茎）。
 *   - 食材名必须**精确**：卖的是猪肝就写猪肝，不是猪肉。
 *
 * **这张表必须覆盖 catalog.ts 里所有被引用的食材**，`npm run check:data` 会断言，
 * 少一个就构建失败 —— 那道菜在食材页永远推荐不出来。
 */
export interface IngredientSub {
  /** 小分类标题，如「猪肉」。**最多 4 个字**，见 `CATEGORY_TITLE_MAX` */
  title: string
  /** 具体食材，必须与 catalog.ts 里的写法逐字一致 */
  items: string[]
}

export interface IngredientGroup {
  /** 大类标题，必须等于 INGREDIENT_TAGS 中的一项。**最多 4 个字** */
  title: string
  sub: IngredientSub[]
}

/**
 * 分类标题的长度上限：**4 个字**。
 *
 * ## 为什么这是个必须写下来的规矩
 *
 * 食材页左栏是**固定宽度**的一列（`.body` 的 `grid-template-columns: 112px 1fr`）。
 * 固定宽度是为了对齐 —— 左栏宽度要是跟着名字长短变，切大类时整栏会一伸一缩，
 * 右边两列 chip 也跟着重排，用户的原话是「这框左右应该固定大小啊，
 * 不能字体长度不一样，就又大又小的」。
 *
 * 而固定宽度就得有个上限：左栏在 112px 下，条目可用 96px，
 * 正好装得下「瓜果茄豆 + 数字」这种 5 字（4 字名 + 2 位数字）。
 * 名字要是能到 5 个字，数字就被挤出卡片 —— 这个 bug 已经发生过两次
 * （截图上「瓜果茄豆 14」「米面粉条 11」的数字都半截在框外）。
 *
 * 只靠调 CSS 治不了根：今天把 112 改成 128，明天有人加个 6 字分类，同样的事再来一遍。
 * 所以把**数据**框住 —— 名字最多 4 个字，`npm run check:data` 断言，
 * 超了直接构建失败，逼着改的人换一个更短的说法（「浆果柑橘」比「浆果与柑橘类」好读得多，
 * 短名对用户也更好扫）。界面那边就可以放心用固定宽度。
 *
 * 4 这个数不是拍的：现有 21 个小分类里最长就是 4 字
 * （瓜果茄豆 / 米面粉条 / 常见水果 / 热带水果 / 浆果柑橘），
 * 说明 4 字够表达，没有哪个分类非得写更长。
 */
export const CATEGORY_TITLE_MAX = 4

export const INGREDIENT_GROUPS: IngredientGroup[] = [
  {
    title: '肉禽',
    sub: [
      {
        title: '猪肉',
        items: ['五花肉', '猪里脊', '猪瘦肉', '猪前腿肉', '猪肉糜', '排骨', '猪蹄', '猪肝', '肥肠'],
      },
      {
        title: '牛羊肉',
        items: ['牛里脊', '牛腩', '牛腱子', '牛肉糜', '肥牛', '驴肉', '羊腿肉', '羊腩'],
      },
      {
        title: '鸡类',
        items: ['整鸡', '鸡腿', '鸡胸肉', '鸡翅中', '鸡翅尖', '鸡爪', '鸡胗'],
      },
      {
        title: '鸭鹅',
        items: ['鸭肉', '鸭腿', '鸭翅', '鸭掌', '鸭血', '鸭胗', '鹅肉', '鹅腿'],
      },
      {
        title: '其他禽类',
        items: ['乳鸽', '鹌鹑', '火鸡胸'],
      },
      {
        title: '加工肉',
        items: ['火腿', '培根', '腊肉', '腊肠'],
      },
    ],
  },
  {
    title: '水产',
    sub: [
      {
        title: '鱼类',
        items: ['草鱼', '鲈鱼', '鲫鱼', '鲤鱼', '带鱼', '三文鱼', '金枪鱼', '鱼头', '黑鱼', '黄花鱼', '鳕鱼', '龙利鱼', '巴沙鱼', '鱼丸'],
      },
      {
        title: '虾蟹贝',
        items: ['鲜虾', '大虾', '虾仁', '虾米', '虾滑', '蛤蜊', '鱿鱼', '蟹', '扇贝', '生蚝', '蚬子', '蛏子', '海参', '鲍鱼'],
      },
      {
        title: '藻类',
        items: ['海带', '紫菜', '裙带菜', '海白菜'],
      },
    ],
  },
  {
    title: '蔬菜',
    sub: [
      {
        title: '叶菜',
        items: ['白菜', '菠菜', '生菜', '芹菜', '韭菜', '油菜', '空心菜', '茼蒿', '荠菜', '包菜', '娃娃菜', '蒜苔', '雪菜', '绿豆芽', '黄豆芽', '豆芽'],
      },
      {
        title: '根茎',
        items: ['土豆', '胡萝卜', '萝卜', '洋葱', '莲藕', '山药', '莴笋', '红薯', '紫薯'],
      },
      {
        title: '瓜果茄豆',
        items: ['番茄', '黄瓜', '茄子', '青椒', '南瓜', '丝瓜', '西葫芦', '冬瓜', '玉米', '四季豆', '豆角', '毛豆', '花菜', '西兰花', '苦瓜', '秋葵'],
      },
      {
        title: '菌菇',
        items: ['香菇', '木耳', '金针菇', '蘑菇', '杏鲍菇', '银耳'],
      },
      {
        title: '豆制品',
        items: ['豆腐', '嫩豆腐', '老豆腐', '内酯豆腐', '千页豆腐', '豆干', '腐竹', '豆腐皮', '油豆腐', '豆浆'],
      },
    ],
  },
  {
    title: '蛋奶',
    sub: [
      {
        title: '蛋类',
        items: ['鸡蛋', '鸭蛋', '皮蛋', '咸蛋黄', '鹌鹑蛋', '蛋清'],
      },
      {
        title: '奶制品',
        items: ['牛奶', '酸奶', '芝士', '黄油', '淡奶油', '炼乳', '奶粉', '马斯卡彭', '豆奶'],
      },
    ],
  },
  {
    title: '主食',
    sub: [
      {
        title: '米面粉条',
        items: ['米饭', '糯米', '大米', '糯米粉', '米粉', '米线', '河粉', '粿条', '肠粉', '土豆粉', '宽粉', '红薯粉', '粉皮', '粉丝', '粉条', '蒸肉米粉', '面条', '意面', '面粉', '燕麦', '玉米面', '小米', '年糕'],
      },
      {
        title: '面点',
        items: ['面包', '吐司', '馒头', '花卷', '饺子', '馄饨', '饼'],
      },
      {
        title: '杂粮豆',
        items: ['红豆', '绿豆', '花生', '板栗', '黑米'],
      },
    ],
  },
  {
    title: '水果',
    sub: [
      {
        title: '常见水果',
        items: ['苹果', '梨', '桃子', '西瓜', '葡萄', '菠萝', '李子', '杏', '柿子', '石榴', '樱桃', '哈密瓜'],
      },
      {
        title: '热带水果',
        items: ['香蕉', '芒果', '猕猴桃', '牛油果', '柠檬', '火龙果', '木瓜', '荔枝', '龙眼', '百香果', '椰子', '榴莲'],
      },
      {
        title: '浆果柑橘',
        items: ['草莓', '蓝莓', '橙子', '橘子', '柚子', '树莓', '蔓越莓'],
      },
    ],
  },
]

/** 全部食材，顺序与表内一致（食材页「全部」视图直接用它） */
export const INGREDIENTS: string[] = INGREDIENT_GROUPS.flatMap((g) => g.sub.flatMap((s) => s.items))

/** 食材 → 所属大类。候选池分桶、食材页顶部高亮都走它。 */
const GROUP_OF = new Map<string, string>()
/** 食材 → 所属小分类。 */
const SUB_OF = new Map<string, string>()
for (const group of INGREDIENT_GROUPS) {
  for (const sub of group.sub) {
    for (const item of sub.items) {
      if (!GROUP_OF.has(item)) GROUP_OF.set(item, group.title)
      if (!SUB_OF.has(item)) SUB_OF.set(item, sub.title)
    }
  }
}

export const ingredientGroupsAll = (): IngredientGroup[] => INGREDIENT_GROUPS

/** 某样食材属于哪个大类；不在表里返回空串 */
export function ingredientGroupOf(ingredient: string): string {
  return GROUP_OF.get(ingredient) ?? ''
}

/** 某样食材属于哪个小分类；不在表里返回空串 */
export function ingredientSubOf(ingredient: string): string {
  return SUB_OF.get(ingredient) ?? ''
}

/** 大类下的小分类列表（食材页左栏） */
export function subsOfGroup(groupTitle: string): IngredientSub[] {
  return INGREDIENT_GROUPS.find((g) => g.title === groupTitle)?.sub ?? []
}

/** 某道菜的食材里，第一个能归类的食材所属大类 —— 候选池分桶用 */
export function groupOfDishIngredients(ingredients: string[]): string {
  for (const item of ingredients) {
    const g = GROUP_OF.get(item)
    if (g) return g
  }
  return ''
}

/**
 * 三餐默认推荐食材。
 *
 * 早先午餐写的是「青菜」，那不是一个具体食材、表里也没有，
 * 于是默认选中项在食材页根本高亮不出来。现在改成表里真实存在的名字。
 */
export const DEFAULT_INGREDIENTS: Record<'breakfast' | 'lunch' | 'dinner', string[]> = {
  breakfast: ['鸡蛋', '牛奶', '燕麦'],
  lunch: ['猪里脊', '番茄', '油菜'],
  dinner: ['草鱼', '嫩豆腐', '西兰花'],
}
