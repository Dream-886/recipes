import { useCallback, useEffect, useRef, useState } from 'react';
import Icon from '../components/Icons.jsx';
import Portal from '../components/Portal.jsx';
import {
  adminAddTitle,
  adminAiQuota,
  adminDashboard,
  adminClearNotice,
  adminGetNotice,
  adminSendNotice,
  adminAudit,
  adminDeleteTitle,
  adminDeleteUser,
  adminFlagRecipe,
  adminPatchUser,
  adminRecipes,
  adminSetSettings,
  adminSaveSiteConfig,
  adminUsers,
  adminAiCovers,
  adminGenerateCover,
  fetchSiteConfig,
  adminGetCarousel,
  adminSaveCarousel,
  adminPushCarousel,
  adminPushNotice,
} from '../lib/cloud.js';
import { preparePhoto } from '../lib/image.js';
import { uploadPhoto } from '../lib/cloud.js';
import { haptic } from '../lib/haptic.js';
import { SKINS, setShareStyle, setSkin, useShareStyle, useSkin } from '../lib/skin.js';
import { SHARE_STYLES } from '../lib/shareStyles.js';

const when = (at) => {
  if (!at) return '还没登录过';
  const diff = Date.now() - at;
  const day = 86400000;
  if (diff < 3600000) return '刚刚';
  if (diff < day) return `${Math.floor(diff / 3600000)} 小时前`;
  if (diff < day * 30) return `${Math.floor(diff / day)} 天前`;
  return new Date(at).toLocaleDateString('zh-CN');
};

// 额度卡片用的小工具：金额两位小数，token 上万就换算，别让人数零。
const money = (value) => (Number.isFinite(Number(value)) ? Number(value).toFixed(2) : '—');
const tokens = (value) => {
  const n = Number(value || 0);
  if (n >= 100000000) return `${(n / 100000000).toFixed(2)} 亿 token`;
  if (n >= 10000) return `${(n / 10000).toFixed(1)} 万 token`;
  return `${n} token`;
};
// 同一行里并排放两个数时用这个，省掉重复的「token」，免得挤成两行。
const wan = (value) => {
  const n = Number(value || 0);
  if (n >= 100000000) return `${(n / 100000000).toFixed(2)} 亿`;
  if (n >= 10000) return `${(n / 10000).toFixed(1)} 万`;
  return String(n);
};

// 「设置」里东西太多，一页铺下来又长又难找，拆成三个子页：先选一类，再进去改。
const SITE_PAGES = [
  { id: 'appearance', label: '界面风格', note: '全站统一：界面风格、分享页风格', icon: 'palette' },
  { id: 'account', label: '账号', note: '注册方式、邀请码、称号', icon: 'user' },
  { id: 'ai', label: 'AI 与额度', note: '豆包额度、频率限制', icon: 'sparkle' },
  { id: 'content', label: '内容', note: '公告通知、首页运营', icon: 'info' },
  { id: 'carousel', label: '广场轮播', note: '活动轮播图、活动介绍', icon: 'image' },
  { id: 'update', label: '版本更新', note: '最新版本、强制更新（仅 Android）', icon: 'clock' },
];

const DEFAULT_CAROUSEL = [
  { id: 'slide-1', enabled: true, tag: '本周活动', title: '暖冬下饭季', subtitle: '精选 12 道热菜，收藏照着做', image: '', linkType: 'none', linkValue: '' },
  { id: 'slide-2', enabled: true, tag: '专题合集', title: '一人食的仪式感', subtitle: '简单一锅，也要好好吃饭', image: '', linkType: 'none', linkValue: '' },
  { id: 'slide-3', enabled: true, tag: '创作者活动', title: '万能料汁征集', subtitle: '分享你的私房调味配方', image: '', linkType: 'none', linkValue: '' },
];

const MODES = [
  { id: 'open', label: '关闭', note: '谁拿链接都能注册，注册完直接能看菜谱。' },
  { id: 'code', label: '邀请码', note: '注册时必须填对邀请码。' },
  { id: 'review', label: '管理员审核', note: '注册后要你点通过，才能进菜谱页。' },
];

// 管理面板：用户 / 菜谱 / 站点设置。
// 所有危险操作都走应用内确认层，不用浏览器弹窗。
// 频率限制可改的几项：key 对上 worker 里的 limit_* 设置。
const LIMIT_FIELDS = [
  { key: 'register', label: '注册', icon: 'plus', unit: '次 / 小时 · 每个 IP' },
  { key: 'login', label: '登录', icon: 'lock', unit: '次 / 10 分钟 · 每个 IP' },
  { key: 'recover', label: '恢复码', icon: 'file', unit: '次 / 小时 · 每个账号' },
  { key: 'ai', label: 'AI 识别', icon: 'camera', unit: '次 / 天 · 每人' },
  { key: 'photo', label: '照片上传', icon: 'upload', unit: '张 / 小时 · 每人' },
];

// 审计日志里的动作名翻成人话。
const ACTIONS = {
  // 管理员动作
  'user.update': '修改用户',
  'user.delete': '删除用户',
  'recipe.hide': '隐藏菜谱',
  'recipe.restore': '恢复菜谱',
  'notice.send': '发布公告',
  'notice.clear': '撤回公告',
  'settings.update': '修改站点设置',
  'title.add': '新增称号',
  'title.delete': '删除称号',
  // 用户自己的动作
  'auth.register': '注册账号',
  'auth.login': '登录',
  'auth.recover': '恢复码重设密码',
  'ai.scan': '拍照识别',
  'ai.import': '抖音图文导入',
  'ai.formula': '配料表反推',
  'recipe.add': '新加菜谱',
  'recipe.edit': '编辑菜谱',
  'recipe.copy': '收藏菜谱',
  'recipe.delete': '删除菜谱',
  'ai.cover': 'AI 生成配图',
};

// 看板柱状图的星期标签（北京时间）。
const WEEKDAY = ['日', '一', '二', '三', '四', '五', '六'];

// 日志筛选：管理员动作用 ADM，用户自己的动作用 USER。
const ADMIN_ACTIONS = new Set([
  'user.update', 'user.delete', 'recipe.hide', 'recipe.restore', 'notice.send',
  'notice.clear', 'settings.update', 'title.add', 'title.delete',
]);

export default function Admin({ user, onBack }) {
  const [tab, setTab] = useState('overview');
  const [dash, setDash] = useState(null);
  // 设置页里的子页：null 是先选一类的目录，其余是对应那一类。
  const [sitePage, setSitePage] = useState(null);
  const [users, setUsers] = useState([]);
  const [recipes, setRecipes] = useState([]);
  const [logs, setLogs] = useState([]);
  const [logFilter, setLogFilter] = useState('all');
  // 顶部「用户 / 菜谱」数量：初始还不知道，显示省略号，等看板或列表接口回来再填。
  const [stats, setStats] = useState(null);
  const [site, setSite] = useState({
    regMode: 'open',
    regCode: '',
    titles: [],
    imageModel: '4.0',
    aiCoverEnabled: true,
  });
  // 0 表示不限；单位固定，管理员只改数字。
  const [limits, setLimits] = useState({ register: 10, login: 30, recover: 8, ai: 30, photo: 120 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [confirm, setConfirm] = useState(null);
  const [editing, setEditing] = useState(null);
  const [newTitle, setNewTitle] = useState('');
  const [newTitleAdmin, setNewTitleAdmin] = useState(false);
  // 豆包额度：余额要 AK/SK，用量是我们自己记的
  const [quota, setQuota] = useState(null);
  const [quotaBusy, setQuotaBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeBody, setNoticeBody] = useState('');
  // false = 只弹一次（默认），true = 每次打开都弹。
  const [noticeRepeat, setNoticeRepeat] = useState(false);
  const [siteConfig, setSiteConfig] = useState(null);
  const [siteConfigBusy, setSiteConfigBusy] = useState(false);
  const [siteConfigDraft, setSiteConfigDraft] = useState(null);
  const [editingSiteConfig, setEditingSiteConfig] = useState(false);
  const [siteConfigSaveBusy, setSiteConfigSaveBusy] = useState(false);
  const [appUpdate, setAppUpdate] = useState(null);
  const [appUpdateDraft, setAppUpdateDraft] = useState(null);
  const [editingAppUpdate, setEditingAppUpdate] = useState(false);
  const [appUpdateSaveBusy, setAppUpdateSaveBusy] = useState(false);
  // AI 配图：无图菜谱清单、批量生成进度、停止标记。
  const [covers, setCovers] = useState(null);
  const [coverBusy, setCoverBusy] = useState(false);
  const [coverJob, setCoverJob] = useState(null);
  const [coverError, setCoverError] = useState('');
  const coverStop = useRef(false);
  const skin = useSkin();
  const shareStyle = useShareStyle();

  const load = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      if (tab === 'overview') {
        const data = await adminDashboard();
        if (data) {
          setDash(data);
          // 看板里已经带了用户数 / 菜谱数，顺手同步到顶部标签，
          // 不用等点进「用户」或「菜谱」那一页才显示出来。
          setStats({ users: data.users || 0, recipes: data.recipes || 0, photos: data.photos || 0 });
        }
      } else if (tab === 'users') {
        const data = await adminUsers();
        if (data) {
          setUsers(data.users || []);
          if (data.stats) {
            setStats(data.stats);
            setDash(data.stats);
          }
        }
      } else if (tab === 'recipes') {
        const data = await adminRecipes();
        if (data) {
          setRecipes(data.recipes || []);
          if (data.stats) {
            setStats(data.stats);
            setDash(data.stats);
          }
        }
      } else if (tab === 'logs') {
        const data = await adminAudit();
        if (data) setLogs(data.logs || []);
      } else {
        const data = await adminSetSettings({});
        if (data) {
          setSite({
            regMode: data.regMode || 'open',
            regCode: data.regCode || '',
            titles: data.titles || [],
            skin: data.skin || 'paper',
            shareStyle: data.shareStyle || 'j',
            imageModel: data.imageModel || '4.0',
            aiCoverEnabled: data.aiCoverEnabled !== false,
          });
          if (data.limits) setLimits((current) => ({ ...current, ...data.limits }));
          if (data.appUpdate) setAppUpdate(data.appUpdate);
          if (data.skin) setSkin(data.skin);
          if (data.shareStyle) setShareStyle(data.shareStyle);
        }
      }
    } catch (err) {
      setError((err && err.message) || '读不到数据');
    } finally {
      setBusy(false);
    }
  }, [tab]);

  useEffect(() => {
    load();
  }, [load]);

  // 进「设置」页才查额度，别在用户/菜谱页白花一次请求。
  const loadQuota = useCallback(async () => {
    setQuotaBusy(true);
    try {
      const data = await adminAiQuota();
      if (data) setQuota(data);
    } catch (err) {
      setQuota((prev) => ({ ...(prev || {}), error: (err && err.message) || '查不到额度' }));
    } finally {
      setQuotaBusy(false);
    }
  }, []);

  useEffect(() => {
    if (tab !== 'site') return;
    loadQuota();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') loadQuota();
    }, 15000);
    return () => clearInterval(timer);
  }, [tab, sitePage, loadQuota]);

  // AI 配图：进入「AI 与额度」子页时拉一次无图菜谱清单和当前模型。
  const loadCovers = useCallback(async () => {
    try {
      const data = await adminAiCovers();
      if (data) {
        setCovers(data);
        setSite((prev) => ({
          ...prev,
          imageModel: data.model || prev.imageModel || '4.0',
          aiCoverEnabled: data.aiCoverEnabled !== false,
        }));
      }
    } catch (err) {
      setCoverError((err && err.message) || '读不到无图菜谱');
    }
  }, []);

  useEffect(() => {
    if (tab === 'site' && sitePage === 'ai') {
      setCoverError('');
      loadCovers();
    }
  }, [tab, sitePage, loadCovers]);

  // 称号列表跟当前 tab 无关，用户页打开编辑弹层也要用得上，所以单独拉一次。
  useEffect(() => {
    let alive = true;
    adminSetSettings({})
      .then((data) => {
        if (alive && data) {
          setSite({
            regMode: data.regMode || 'open',
            regCode: data.regCode || '',
            titles: data.titles || [],
            imageModel: data.imageModel || '4.0',
            aiCoverEnabled: data.aiCoverEnabled !== false,
          });
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  // 公告：跟 tab 无关，进页面就拉一次当前生效的那条。
  useEffect(() => {
    let alive = true;
    adminGetNotice()
      .then((data) => {
        if (alive && data) setNotice(data.notice || null);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  // 站点运营配置：首页推荐位、活动等，由管理员在后台修改。
  const loadSiteConfig = useCallback(async () => {
    setSiteConfigBusy(true);
    try {
      const data = await fetchSiteConfig();
      if (data) setSiteConfig(data.siteConfig || data || null);
    } catch {
      setSiteConfig(null);
    } finally {
      setSiteConfigBusy(false);
    }
  }, []);

  useEffect(() => {
    loadSiteConfig();
  }, [loadSiteConfig]);

  const sendNotice = async () => {
    if (!noticeBody.trim()) {
      setError('公告内容不能空着');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const data = await adminSendNotice({ title: noticeTitle.trim(), body: noticeBody.trim(), once: !noticeRepeat });
      if (data) setNotice(data.notice || null);
      setNoticeTitle('');
      setNoticeBody('');
      haptic('light');
      flash(noticeRepeat ? '公告已发出，每次打开都会弹' : '公告已发出，大家下次打开就会看到');
    } catch (err) {
      setError((err && err.message) || '没发出去');
    } finally {
      setBusy(false);
    }
  };

  const pushNotice = async () => {
    setBusy(true);
    setError('');
    try {
      const data = await adminPushNotice({ title: noticeTitle.trim(), body: noticeBody.trim() });
      if (data) {
        if (data.notice) setNotice(data.notice);
        flash('公告已推送到所有用户的通知中心');
      }
    } catch (err) {
      setError((err && err.message) || '推送失败');
    } finally {
      setBusy(false);
    }
  };

  const withdrawNotice = () =>
    ask('撤回这条公告？', '撤回后还没看到的人也不会再看到了。', () =>
      act(async () => {
        await adminClearNotice();
        setNotice(null);
      }, '公告已撤回'),
    );

  const flash = (message) => {
    setNote(message);
    setTimeout(() => setNote(''), 2000);
  };

  const act = async (job, message) => {
    setError('');
    try {
      await job();
      haptic('light');
      await load();
      flash(message);
    } catch (err) {
      setError((err && err.message) || '没成功');
    }
  };

  const ask = (title, text, job) => setConfirm({ title, text, job });

  // 日志按「谁做的」分：管理员动作和用户自己的动作混在一起看不清。
  const visibleLogs = logs.filter((item) => {
    if (logFilter === 'all') return true;
    return logFilter === 'admin' ? ADMIN_ACTIONS.has(item.action) : !ADMIN_ACTIONS.has(item.action);
  });

  const saveMode = (mode) =>
    act(async () => {
      const data = await adminSetSettings({ regMode: mode });
      if (data) setSite({ regMode: data.regMode, regCode: data.regCode || '', titles: data.titles || [] });
    }, '注册方式已更新');

  const saveLimits = () =>
    act(async () => {
      const data = await adminSetSettings({ limits });
      if (data && data.limits) setLimits(data.limits);
    }, '频率限制已保存');

  // 切换全站界面风格：写进 settings 的 ui_skin，所有用户共用；自己这边立刻换上。
  const saveSkin = (id) =>
    act(async () => {
      const data = await adminSetSettings({ skin: id });
      if (data && data.skin) setSkin(data.skin);
    }, '界面风格已切换，全站生效');

  // 切换全站分享页风格：写进 settings 的 share_style，所有用户共用。
  const saveShareStyle = (id) =>
    act(async () => {
      const data = await adminSetSettings({ shareStyle: id });
      if (data && data.shareStyle) setShareStyle(data.shareStyle);
    }, '分享页风格已切换，全站生效');

  const saveImageModel = (model) =>
    act(async () => {
      const data = await adminSetSettings({ imageModel: model });
      if (data) {
        setSite((prev) => ({
          ...prev,
          imageModel: data.imageModel || model,
          aiCoverEnabled: data.aiCoverEnabled !== false,
        }));
        setCovers((prev) =>
          prev
            ? {
                ...prev,
                model: data.imageModel || model,
                quota: prev.quota ? { ...prev.quota, imageModel: data.imageModel || model } : prev.quota,
              }
            : prev,
        );
      }
    }, 'AI 配图模型已切换');

  const saveAiCoverEnabled = (enabled) =>
    act(async () => {
      const data = await adminSetSettings({ aiCoverEnabled: enabled });
      if (data) {
        setSite((prev) => ({
          ...prev,
          aiCoverEnabled: data.aiCoverEnabled !== false,
          imageModel: data.imageModel || prev.imageModel,
        }));
        setCovers((prev) => (prev ? { ...prev, aiCoverEnabled: data.aiCoverEnabled !== false } : prev));
      }
    }, enabled ? 'AI 配图已开启' : 'AI 配图已停用');

  // 按顺序一张一张生成；进度写在 coverJob 里，遇到额度/模型/权限类错误就停。
  const runCoverJob = async (list, force = false) => {
    if (!list.length || coverBusy) return;
    coverStop.current = false;
    setCoverError('');
    setCoverBusy(true);
    setCoverJob({ done: 0, total: list.length, title: list[0].title || '' });
    let done = 0;
    try {
      for (let i = 0; i < list.length; i += 1) {
        if (coverStop.current) break;
        const item = list[i];
        setCoverJob({ done, total: list.length, title: item.title || '' });
        try {
          await adminGenerateCover(item.id, Boolean(force));
          done += 1;
          setCoverJob({ done, total: list.length, title: item.title || '' });
        } catch (err) {
          const message = (err && err.message) || '生成失败';
          setCoverError(message);
          if (/额度|余额|开通|下线|retir|模型|到期|停用|权限|已有照片|没有这道菜/i.test(message)) {
            coverStop.current = true;
            break;
          }
        }
      }
    } finally {
      setCoverBusy(false);
      setCoverJob(null);
    }
    await loadCovers();
    await load();
  };

  const fillMissingCovers = () => {
    const list = ((covers && covers.items) || []).filter((item) => !item.hasCover);
    if (list.length) runCoverJob(list, false);
  };

  const regenerateCover = (item) => runCoverJob([item], true);

  const stopCoverJob = () => {
    coverStop.current = true;
  };

  const editSiteConfig = () => {
    setSiteConfigDraft({
      recommend: siteConfig?.recommend || { enabled: false, title: '', text: '', actionType: 'none', actionValue: '', startAt: 0, endAt: 0 },
      activity: {
        enabled: false,
        id: '',
        title: '',
        text: '',
        buttonText: '',
        actionType: 'none',
        actionValue: '',
        startAt: 0,
        endAt: 0,
        // 默认只显示一次；老配置没有这个字段的，也按「只显示一次」处理，行为不变。
        once: true,
        ...(siteConfig?.activity || {}),
      },
    });
    setEditingSiteConfig(true);
    setError('');
  };

  const saveSiteConfig = async () => {
    setSiteConfigSaveBusy(true);
    setError('');
    try {
      const data = await adminSaveSiteConfig({ siteConfig: siteConfigDraft });
      if (data) {
        setSiteConfig(data.siteConfig || data || null);
        setEditingSiteConfig(false);
        setSiteConfigDraft(null);
        flash('运营配置已保存');
      }
    } catch (err) {
      setError((err && err.message) || '保存失败');
    } finally {
      setSiteConfigSaveBusy(false);
    }
  };

  const updateCarousel = (idx, patch) => {
    setSiteConfigDraft((d) => ({
      ...d,
      carousel: (d.carousel || []).map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    }));
  };
  const addCarousel = () => {
    setSiteConfigDraft((d) => {
      const list = d.carousel || [];
      if (list.length >= 5) return d;
      const nextIndex = list.length + 1;
      return {
        ...d,
        carousel: [...list, { id: `slide-${Date.now()}`, enabled: true, tag: '', title: '', subtitle: '', image: '', linkType: 'none', linkValue: '' }],
      };
    });
  };
  const removeCarousel = (idx) => {
    setSiteConfigDraft((d) => ({ ...d, carousel: (d.carousel || []).filter((_, i) => i !== idx) }));
  };

  const editAppUpdate = () => {
    const u = appUpdate || {};
    setAppUpdateDraft({
      latest: u.latest || '2.0.4',
      min: u.min || '2.0.0',
      force: !!u.force,
      notes: (u.notes || []).join('\n'),
      androidUrl: u.androidUrl || '',
      iosUrl: u.iosUrl || '',
    });
    setEditingAppUpdate(true);
    setError('');
  };
  const saveAppUpdate = async () => {
    if (!appUpdateDraft) return;
    setAppUpdateSaveBusy(true);
    setError('');
    try {
      const data = await adminSetSettings({
        appUpdate: {
          latest: appUpdateDraft.latest.trim(),
          min: appUpdateDraft.min.trim(),
          force: !!appUpdateDraft.force,
          notes: appUpdateDraft.notes.split('\n').map((n) => n.trim()).filter(Boolean),
          androidUrl: appUpdateDraft.androidUrl.trim(),
          iosUrl: appUpdateDraft.iosUrl.trim(),
        },
      });
      if (data) {
        if (data.appUpdate) setAppUpdate(data.appUpdate);
        setEditingAppUpdate(false);
        setAppUpdateDraft(null);
        flash('版本更新配置已保存');
      }
    } catch (err) {
      setError((err && err.message) || '保存失败');
    } finally {
      setAppUpdateSaveBusy(false);
    }
  };

  const makeCode = () =>
    act(async () => {
      const code = Math.random().toString(36).slice(2, 8).toUpperCase();
      const data = await adminSetSettings({ regMode: 'code', regCode: code });
      if (data) setSite({ regMode: data.regMode, regCode: data.regCode || '', titles: data.titles || [] });
    }, '邀请码已生成');

  const dropCode = () =>
    ask('删掉邀请码？', '删掉之后「邀请码」模式就用不了了，记得先换模式。', () =>
      act(async () => {
        const data = await adminSetSettings({ regCode: '' });
        if (data) setSite({ regMode: data.regMode, regCode: '', titles: data.titles || [] });
      }, '邀请码已删除'),
    );

  // 进了子页，左上角返回是回目录，不是回上一屏。
  const inSitePage = tab === 'site' && sitePage;
  const sitePageLabel = inSitePage ? SITE_PAGES.find((item) => item.id === sitePage)?.label : '';

  const openSitePage = (id) => {
    haptic('light');
    setSitePage(id);
    window.scrollTo({ top: 0 });
  };

  const backToSiteMenu = () => {
    setSitePage(null);
    window.scrollTo({ top: 0 });
  };

  // 看板柱子高度：按这一周的最大值归一，全是 0 时也留一点高度，别让柱子消失。
  const weekDays = (dash && dash.week && dash.week.days) || [];
  const weekMax = Math.max(1, ...weekDays.map((day) => day.calls));

  return (
    <div className="settings screen-enter">
      <header className="bar">
        <button
          className="round plain"
          onClick={() => {
            if (inSitePage) backToSiteMenu();
            else onBack();
          }}
          aria-label="返回"
        >
          <Icon name="back" size={20} />
        </button>
        <strong>{inSitePage ? sitePageLabel : '管理员设置'}</strong>
      </header>

      {inSitePage ? null : (
        <div className="set-seg admin-seg">
          {[
            ['overview', '概览'],
            ['users', `用户 ${stats ? stats.users : '…'}`],
            ['recipes', `菜谱 ${stats ? stats.recipes : '…'}`],
            ['logs', '日志'],
            ['site', '设置'],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={tab === id ? 'on' : ''}
              onClick={() => {
                setTab(id);
                setSitePage(null);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {error ? <p className="auth-error admin-error">{error}</p> : null}
      {note ? <p className="admin-toast">{note}</p> : null}

      {tab === 'overview' ? (
        <>
          <section className="set-sec">
            <div className="dash-kpi">
              <div className="dash-k">
                <span>今日新注册</span>
                <b>{dash ? dash.today.newUsers : '—'}</b>
              </div>
              <div className="dash-k">
                <span>今日识别</span>
                <b>
                  {dash ? dash.today.scans : '—'}
                  <em>次</em>
                </b>
              </div>
              <div className="dash-k">
                <span>今日新增菜谱</span>
                <b>{dash ? dash.today.newRecipes : '—'}</b>
              </div>
              <div className="dash-k">
                <span>7 天活跃</span>
                <b>
                  {dash ? dash.week.active : '—'}
                  <em>人</em>
                </b>
              </div>
            </div>
          </section>

          <section className="set-sec">
            <h2>
              <Icon name="sparkle" size={15} />
              本月识别
            </h2>
            <div className="set-panel">
              <div className="set-row">
                <span className="set-label">次数</span>
                <span className="set-value">{dash ? `${dash.month.calls} 次` : '—'}</span>
              </div>
              <div className="set-row">
                <span className="set-label">token 用量</span>
                <span className="set-value">{dash ? `${wan(dash.month.tokens)} token` : '—'}</span>
              </div>
              <div className="set-row col">
                <div className="ai-free-top">
                  <span className="set-label nowrap">最近 7 天</span>
                  <span className="set-value">
                    {dash ? `共 ${weekDays.reduce((sum, day) => sum + day.calls, 0)} 次` : '—'}
                  </span>
                </div>
                <div className="dash-bars">
                  {weekDays.map((day, index) => (
                    <i
                      key={day.start}
                      className={index === weekDays.length - 1 ? 'on' : ''}
                      style={{ height: `${Math.max(6, Math.round((day.calls / weekMax) * 100))}%` }}
                    />
                  ))}
                </div>
                <div className="dash-days">
                  {weekDays.map((day, index) => (
                    <span key={day.start}>
                      {index === weekDays.length - 1 ? '今' : `周${WEEKDAY[new Date(day.start + 8 * 3600000).getUTCDay()]}`}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </section>

          <section className="set-sec">
            <h2>
              <Icon name="info" size={15} />
              待处理
            </h2>
            <div className="set-panel">
              <div className="set-row">
                <span className="set-label">待审核账号</span>
                <span className="set-value">{dash ? `${dash.pending.users} 个` : '—'}</span>
              </div>
              <div className="set-row">
                <span className="set-label">已隐藏菜谱</span>
                <span className="set-value">{dash ? `${dash.pending.hidden} 道` : '—'}</span>
              </div>
              <div className="set-row">
                <span className="set-label">照片占用</span>
                <span className="set-value">
                  {dash ? `${dash.storage.photos} 张 · ${Math.round(dash.storage.bytes / 1048576)} MB` : '—'}
                </span>
              </div>
            </div>
          </section>

          <section className="set-sec">
            <h2>
              <Icon name="sparkle" size={15} />
              豆包额度
            </h2>
            <div className="set-panel">
              <div className="set-row col">
                <div className="ai-free-top">
                  <span className="set-label nowrap">免费额度</span>
                  <span className="set-value">
                    {dash && dash.aiPro && dash.aiPro.free
                      ? dash.aiPro.free.remaining > 0
                        ? `剩 ${wan(dash.aiPro.free.remaining)} / 共 ${wan(dash.aiPro.free.total)} token`
                        : `已用完（共 ${wan(dash.aiPro.free.total)} token）`
                      : '—'}
                  </span>
                </div>
                {dash && dash.aiPro && dash.aiPro.free && dash.aiPro.free.total ? (
                  <div className="ai-free-bar">
                    <i
                      style={{
                        width: `${Math.min(100, Math.round(((dash.aiPro.free.remaining || 0) / dash.aiPro.free.total) * 100))}%`,
                      }}
                    />
                  </div>
                ) : null}
              </div>
              <div className="set-row">
                <span className="set-label">已用 token</span>
                <span className="set-value">
                  {dash && dash.aiPro && dash.aiPro.usage && dash.aiPro.usage.all
                    ? `${wan(dash.aiPro.usage.all.total)} token`
                    : dash && dash.aiPro && dash.aiPro.usage
                      ? `${wan(dash.aiPro.usage.month.total)} token`
                      : '—'}
                </span>
              </div>
              <div className="set-row">
                <span className="set-label">估算花费</span>
                <span className="set-value">
                  {dash && dash.aiPro && dash.aiPro.cost ? `¥${money(dash.aiPro.cost.total)}` : '—'}
                </span>
              </div>
              <div className="set-row">
                <span className="set-label">本月识别</span>
                <span className="set-value">
                  {dash && dash.aiPro && dash.aiPro.usage
                    ? `${dash.aiPro.usage.month.calls} 次 · ${wan(dash.aiPro.usage.month.total)} token`
                    : '—'}
                </span>
              </div>
              <div className="set-row">
                <span className="set-label">今天识别</span>
                <span className="set-value">
                  {dash && dash.aiPro && dash.aiPro.usage ? `${dash.aiPro.usage.today.calls} 次` : '—'}
                </span>
              </div>
              <div className="set-row">
                <span className="set-label">模型</span>
                <span className="set-value">{dash && dash.aiPro && dash.aiPro.model ? dash.aiPro.model : '—'}</span>
              </div>
            </div>
          </section>

          <section className="set-sec">
            <h2>
              <Icon name="sparkle" size={15} />
              复核模型额度
            </h2>
            <div className="set-panel">
              <div className="set-row col">
                <div className="ai-free-top">
                  <span className="set-label nowrap">Lite 免费额度</span>
                  <span className="set-value">
                    {dash && dash.aiLite && dash.aiLite.free
                      ? dash.aiLite.free.remaining > 0
                        ? `剩 ${wan(dash.aiLite.free.remaining)} / 共 ${wan(dash.aiLite.free.total)} token`
                        : `已用完（共 ${wan(dash.aiLite.free.total)} token）`
                      : '—'}
                  </span>
                </div>
                {dash && dash.aiLite && dash.aiLite.free && dash.aiLite.free.total ? (
                  <div className="ai-free-bar">
                    <i
                      style={{
                        width: `${Math.min(100, Math.round(((dash.aiLite.free.remaining || 0) / dash.aiLite.free.total) * 100))}%`,
                      }}
                    />
                  </div>
                ) : null}
              </div>
              <div className="set-row">
                <span className="set-label">已用 token</span>
                <span className="set-value">
                  {dash && dash.aiLite && dash.aiLite.usage && dash.aiLite.usage.all
                    ? `${wan(dash.aiLite.usage.all.total)} token`
                    : dash && dash.aiLite && dash.aiLite.usage
                      ? `${wan(dash.aiLite.usage.month.total)} token`
                      : '—'}
                </span>
              </div>
              <div className="set-row">
                <span className="set-label">估算花费</span>
                <span className="set-value">
                  {dash && dash.aiLite && dash.aiLite.cost ? `¥${money(dash.aiLite.cost.total)}` : '—'}
                </span>
              </div>
              <div className="set-row">
                <span className="set-label">本月复核</span>
                <span className="set-value">
                  {dash && dash.aiLite && dash.aiLite.usage
                    ? `${dash.aiLite.usage.month.calls} 次 · ${wan(dash.aiLite.usage.month.total)} token`
                    : '—'}
                </span>
              </div>
              <div className="set-row">
                <span className="set-label">今天复核</span>
                <span className="set-value">
                  {dash && dash.aiLite && dash.aiLite.usage ? `${dash.aiLite.usage.today.calls} 次` : '—'}
                </span>
              </div>
              <div className="set-row">
                <span className="set-label">模型</span>
                <span className="set-value">{dash && dash.aiLite && dash.aiLite.model ? dash.aiLite.model : '—'}</span>
              </div>
            </div>
          </section>

          <section className="set-sec">
            <h2>
              <Icon name="image" size={15} />
              AI 配图额度
            </h2>
            <div className="set-panel">
              {dash && dash.aiImage && Array.isArray(dash.aiImage.models)
                ? dash.aiImage.models.map((item) => (
                    <div className="set-row" key={item.id}>
                      <span className="set-label">{item.label}</span>
                      <span className="set-value">
                        {item.freeTotal ? `剩 ${item.freeRemaining} / 共 ${item.freeTotal} 张` : '无免费额度 · 按量计费'}
                        {item.used ? ` · 已用 ${item.used} 张` : ' · 未使用'}
                        {item.cost != null ? ` · 估算花费 ¥${Number(item.cost || 0).toFixed(2)}` : ''}
                      </span>
                    </div>
                  ))
                : null}
              <div className="set-row">
                <span className="set-label">当前模型</span>
                <span className="set-value">
                  {dash && dash.aiImage
                    ? ((dash.aiImage.models || []).find((item) => item.id === dash.aiImage.imageModel) || {}).label ||
                      dash.aiImage.imageModel
                    : '—'}
                </span>
              </div>
            </div>
          </section>
        </>
      ) : null}

      {tab === 'users' ? (
        <section className="set-sec">
          <div className="set-panel">
            {users.map((item) => {
              const self = user && item.id === user.id;
              return (
                <div className="set-row col admin-row" key={item.id}>
                  <div className="admin-row-top">
                    <span className="admin-who">
                      <span className="admin-avatar" aria-hidden="true">
                        {item.avatar ? (
                          <img src={item.avatar} alt="" loading="lazy" />
                        ) : (
                          <b>{String(item.nick || item.username || '?').slice(0, 1)}</b>
                        )}
                      </span>
                      <span className="admin-name">
                        <b>{item.nick}</b>
                        <em>@{item.username}</em>
                        {item.title ? <span className="admin-tag title">{item.title}</span> : null}
                        {item.role === 'admin' ? <span className="admin-tag">管理员</span> : null}
                        {item.status ? null : <span className="admin-tag off">已停用</span>}
                        {item.approved === 0 ? <span className="admin-tag wait">待审核</span> : null}
                      </span>
                    </span>
                    <span className="admin-meta">
                      {item.points} 分 · {item.recipe_count} 道菜
                    </span>
                  </div>
                  <div className="admin-row-bottom">
                    <span className="admin-meta">
                      注册 {when(item.created_at)} · 上次 {when(item.last_login_at)}
                    </span>
                    <span className="admin-actions">
                      <button type="button" className="admin-btn strong" disabled={busy} onClick={() => setEditing(item)}>
                        管理
                      </button>
                      {item.approved === 0 ? (
                        <button
                          type="button"
                          className="admin-btn"
                          disabled={busy}
                          onClick={() =>
                            act(() => adminPatchUser(item.id, { approved: 1 }), '已通过审核')
                          }
                        >
                          通过
                        </button>
                      ) : null}
                      {self ? (
                        <span className="admin-meta">这是你</span>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="admin-btn"
                            disabled={busy}
                            onClick={() =>
                              ask(
                                item.status ? '恢复这个账号？' : '停用这个账号？',
                                item.status ? `@${item.username} 可以重新登录了。` : `@${item.username} 会被踢下线，也登不进来。`,
                                () => act(() => adminPatchUser(item.id, { status: item.status ? 0 : 1 }), item.status ? '已恢复' : '已停用'),
                              )
                            }
                          >
                            {item.status ? '停用' : '恢复'}
                          </button>
                          <button
                            type="button"
                            className="admin-btn"
                            disabled={busy}
                            onClick={() =>
                              ask(
                                item.role === 'admin' ? '撤销管理员？' : '设为管理员？',
                                item.role === 'admin'
                                  ? `@${item.username} 将看不到管理员设置。`
                                  : `@${item.username} 将能管理所有用户和菜谱。`,
                                () => act(() => adminPatchUser(item.id, { role: item.role === 'admin' ? 'user' : 'admin' }), '已更新'),
                              )
                            }
                          >
                            {item.role === 'admin' ? '撤管' : '升管'}
                          </button>
                          <button
                            type="button"
                            className="admin-btn danger"
                            disabled={busy}
                            onClick={() =>
                              ask('删掉这个账号？', `@${item.username} 的账号会被删除，他加的菜谱会一起隐藏（可以恢复）。`, () =>
                                act(() => adminDeleteUser(item.id), '账号已删除'),
                              )
                            }
                          >
                            删除
                          </button>
                        </>
                      )}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {tab === 'recipes' ? (
        <section className="set-sec">
          <div className="set-panel">
            {recipes.map((item) => (
              <div className="set-row col admin-row" key={item.id}>
                <div className="admin-row-top">
                  <span className="admin-name">
                    <b>{item.title}</b>
                    <em>{item.author_name ? `@${item.author_name}` : '未署名'}</em>
                    {item.deleted ? <span className="admin-tag off">已隐藏</span> : null}
                  </span>
                  <span className="admin-meta">{item.imgs ? `${item.imgs} 张图` : '无图'}</span>
                </div>
                <div className="admin-row-bottom">
                  <span className="admin-meta">{when(item.updated_at)}</span>
                  <span className="admin-actions">
                    <button
                      type="button"
                      className={`admin-btn${item.deleted ? '' : ' danger'}`}
                      disabled={busy}
                      onClick={() =>
                        ask(
                          item.deleted ? '恢复这道菜？' : '隐藏这道菜？',
                          item.deleted ? `「${item.title}」会重新出现在首页。` : `「${item.title}」会从首页和广场消失（可恢复）。`,
                          () => act(() => adminFlagRecipe(item.id, !item.deleted), item.deleted ? '已恢复' : '已隐藏'),
                        )
                      }
                    >
                      {item.deleted ? '恢复' : '删除'}
                    </button>
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {tab === 'logs' ? (
        <section className="set-sec">
          <div className="set-seg admin-seg log-seg">
            {[
              ['all', '全部'],
              ['admin', '管理员'],
              ['user', '用户'],
            ].map(([id, label]) => (
              <button key={id} type="button" className={logFilter === id ? 'on' : ''} onClick={() => setLogFilter(id)}>
                {label}
              </button>
            ))}
          </div>
          <div className="set-panel">
            {visibleLogs.map((item) => (
              <div className="set-row col admin-row" key={item.id}>
                <div className="admin-row-top">
                  <span className="admin-name">
                    <b>{ACTIONS[item.action] || item.action}</b>
                    {item.target ? <em>{item.target}</em> : null}
                  </span>
                  <span className="admin-meta">{when(item.created_at)}</span>
                </div>
                <div className="admin-row-bottom">
                  <span className="admin-meta">
                    <span className={`log-kind${ADMIN_ACTIONS.has(item.action) ? ' admin' : ''}`}>
                      {ADMIN_ACTIONS.has(item.action) ? '管理' : '用户'}
                    </span>
                    {item.actor_name ? ` @${item.actor_name}` : ' 系统'}
                    {item.detail ? ` · ${item.detail}` : ''}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {tab === 'site' && !sitePage ? (
        <section className="set-sec">
          <div className="set-panel admin-menu">
            {SITE_PAGES.map((item) => (
              <button key={item.id} type="button" className="admin-nav" onClick={() => openSitePage(item.id)}>
                <span className="admin-nav-icon">
                  <Icon name={item.icon} size={16} />
                </span>
                <span className="admin-nav-text">
                  <b>{item.label}</b>
                </span>
                <Icon name="chevron" size={15} className="admin-nav-arrow" />
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {tab === 'site' && sitePage === 'appearance' ? (
        <>
          <section className="set-sec">
            <h2>
              <Icon name="palette" size={15} />
              全站界面风格
            </h2>
            <div className="set-panel skin-picker">
              {SKINS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`skin-option${skin === item.id ? ' on' : ''}`}
                  onClick={() => saveSkin(item.id)}
                  disabled={busy || skin === item.id}
                  aria-pressed={skin === item.id}
                >
                  <span
                    className="skin-preview"
                    aria-hidden="true"
                    style={{
                      background: `linear-gradient(135deg, ${item.swatch[0]} 0 52%, ${item.swatch[1]} 52% 100%)`,
                    }}
                  />
                  <span className="skin-copy">
                    <b>{item.label}</b>
                  </span>
                  <span className="skin-check">{skin === item.id ? '当前' : '换这套'}</span>
                </button>
              ))}
            </div>
          </section>
          <section className="set-sec">
            <h2>
              <Icon name="share" size={15} />
              全站分享页风格
            </h2>
            <div className="set-panel skin-picker">
              {SHARE_STYLES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`skin-option${shareStyle === item.id ? ' on' : ''}`}
                  onClick={() => saveShareStyle(item.id)}
                  disabled={busy || shareStyle === item.id}
                  aria-pressed={shareStyle === item.id}
                >
                  <span
                    className="skin-preview"
                    aria-hidden="true"
                    style={{
                      background: `linear-gradient(135deg, ${item.swatch[0]} 0 52%, ${item.swatch[1]} 52% 100%)`,
                    }}
                  />
                  <span className="skin-copy">
                    <b>{item.label}</b>
                    <em>{item.note}</em>
                  </span>
                  <span className="skin-check">{shareStyle === item.id ? '当前' : '换这款'}</span>
                </button>
              ))}
            </div>
          </section>
        </>
      ) : null}

      {tab === 'site' && sitePage === 'account' ? (
        <>
          <section className="set-sec">
            <h2>
              <Icon name="user" size={15} />
              注册设置
            </h2>
            <div className="set-panel">
              <div className="set-row">
                <div className="set-seg admin-mode">
                  {MODES.map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      className={site.regMode === mode.id ? 'on' : ''}
                      onClick={() => saveMode(mode.id)}
                      disabled={busy}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>

              {site.regMode === 'code' ? (
                <>
                  <div className="set-row">
                    <span className="set-label">邀请码</span>
                    <span className="set-value">{site.regCode || '还没生成'}</span>
                  </div>
                  <div className="set-row col">
                    <div className="set-actions">
                      <button className="btn primary" onClick={makeCode} disabled={busy}>
                        {site.regCode ? '重新生成' : '生成邀请码'}
                      </button>
                      {site.regCode ? (
                        <button className="btn danger" onClick={dropCode} disabled={busy}>
                          删除邀请码
                        </button>
                      ) : null}
                    </div>
                  </div>
                </>
              ) : null}
            </div>
          </section>


          <section className="set-sec">
            <h2>
              <Icon name="star" size={15} />
              称号管理
            </h2>
            <div className="set-panel">
              {site.titles.map((item) => (
                <div className="set-row" key={item.id}>
                  <span className="set-label">
                    {item.name}
                    {item.admin_only ? <span className="admin-tag title">仅管理员</span> : null}
                  </span>
                  <button
                    type="button"
                    className="admin-btn danger"
                    disabled={busy}
                    onClick={() =>
                      ask('删掉这个称号？', `戴着「${item.name}」的人会变回没称号。`, () =>
                        act(async () => {
                          const data = await adminDeleteTitle(item.id);
                          if (data && data.titles) setSite((prev) => ({ ...prev, titles: data.titles }));
                        }, '称号已删除'),
                      )
                    }
                  >
                    删除
                  </button>
                </div>
              ))}
              <div className="set-row col">
                <label className="field prof-field">
                  <span>新称号</span>
                  <input
                    value={newTitle}
                    onChange={(event) => setNewTitle(event.target.value)}
                    placeholder="比如：破壁机大师"
                    maxLength={12}
                  />
                </label>
                <div className="set-actions">
                  <button
                    className="btn primary"
                    disabled={busy || !newTitle.trim()}
                    onClick={() =>
                      act(async () => {
                        const data = await adminAddTitle({ name: newTitle.trim(), adminOnly: newTitleAdmin });
                        if (data && data.titles) setSite((prev) => ({ ...prev, titles: data.titles }));
                        setNewTitle('');
                        setNewTitleAdmin(false);
                      }, '称号已添加')
                    }
                  >
                    添加称号
                  </button>
                  <label className="admin-check">
                    <input
                      type="checkbox"
                      checked={newTitleAdmin}
                      onChange={(event) => setNewTitleAdmin(event.target.checked)}
                    />
                    仅管理员可选
                  </label>
                </div>
              </div>
            </div>
          </section>
        </>
      ) : null}

      {tab === 'site' && sitePage === 'ai' ? (
        <>
          <section className="set-sec">
            <h2>
              <Icon name="sparkle" size={15} />
              豆包额度
            </h2>
            <div className="set-panel">
              <div className="set-row ai-quota-top">
                <div>
                  <p className="ai-quota-cap">账户可用余额</p>
                  <p className="ai-quota-num">
                    {quota && quota.balance && quota.balance.available != null ? `¥${money(quota.balance.available)}` : '—'}
                  </p>
                </div>
                <button className="btn" onClick={loadQuota} disabled={quotaBusy}>
                  {quotaBusy ? '刷新中' : '刷新'}
                </button>
              </div>

              {quota && quota.balance ? (
                <div className="set-row">
                  <span className="set-sub">现金 ¥{money(quota.balance.cash)}</span>
                  <span className="set-sub">冻结 ¥{money(quota.balance.freeze)}</span>
                  <span className={`set-sub${quota.balance.arrears > 0 ? ' warn' : ''}`}>欠费 ¥{money(quota.balance.arrears)}</span>
                  {quota.estimatedCostTotal != null ? (
                    <span className="set-sub">已记账估算花费 ¥{money(quota.estimatedCostTotal)}</span>
                  ) : null}
                </div>
              ) : null}

              {quota && !quota.configured ? (
                <div className="set-row col">
                  <p className="set-note">
                    还没配火山引擎的 AK/SK，看不到真实余额。在控制台建一对访问密钥、只给「账单只读」权限，再把 AK 和 SK 写进 Worker 的
                    VOLC_AK / VOLC_SK 就行。
                  </p>
                </div>
              ) : null}

              {quota && quota.balance && (quota.arrears || (quota.balance.available ?? 0) < 0 || (quota.balance.arrears ?? 0) > 0) ? (
                <div className="set-row col">
                  <p className="set-note warn">
                    账户已欠费：可用余额 ¥{money(quota.balance.available)}，欠费 ¥{money(quota.balance.arrears)}。方舟已无法继续调用，请尽快到火山引擎费用中心充值。
                  </p>
                </div>
              ) : quota && quota.balance && quota.balance.available === 0 ? (
                <div className="set-row col">
                  <p className="set-note warn">可用余额是 0，后续调用会失败，请及时到火山引擎费用中心充值。</p>
                </div>
              ) : null}

              {quota && quota.error ? (
                <div className="set-row col">
                  <p className="set-note warn">查余额失败：{quota.error}</p>
                </div>
              ) : null}

              <div className="set-row">
                <span className="set-label">本月识别</span>
                <span className="set-value">
                  {quota ? `${quota.usage.month.calls + (quota.baseline?.calls || 0)} 次` : '—'}
                </span>
              </div>
              <div className="set-row col">
                <div className="ai-free-top">
                  <span className="set-label nowrap">累计已用</span>
                  <span className="set-value">
                    {quota ? `${wan(quota.usage.all?.total ?? quota.usage.month.total)} token` : '—'}
                  </span>
                </div>
                {quota && quota.usage.all ? (
                  <p className="set-note">
                    输入 {wan(quota.usage.all.prompt)} · 输出 {wan(quota.usage.all.completion)}
                  </p>
                ) : null}
              </div>
              <div className="set-row">
                <span className="set-label">今天</span>
                <span className="set-value">
                  {quota ? `${quota.usage.today.calls} 次${quota.dailyLimit ? ` / 上限 ${quota.dailyLimit} 次` : ''}` : '—'}
                </span>
              </div>
              <div className="set-row col">
                <div className="ai-free-top">
                  <span className="set-label">免费额度</span>
                  <span className="set-value">
                    {quota && quota.free
                      ? quota.free.remaining > 0
                        ? `剩 ${wan(quota.free.remaining)} / 共 ${wan(quota.free.total)} token`
                        : `已用完（共 ${wan(quota.free.total)} token）`
                      : '—'}
                  </span>
                </div>
                {quota && quota.free && quota.free.total ? (
                  <div className="ai-free-bar">
                    <i style={{ width: `${Math.min(100, Math.round(((quota.free.remaining || 0) / quota.free.total) * 100))}%` }} />
                  </div>
                ) : null}
                <p className="set-note">
                  免费额度用完后按量计费：输入 ¥6 / 输出 ¥30 每百万 token。
                </p>
                <p className="set-note">
                  估算花费 ¥{money(quota?.cost?.total ?? 0)}（按本地记账 token 估算）
                </p>
              </div>
              <div className="set-row">
                <span className="set-label">模型</span>
                <span className="set-value">{quota && quota.model ? quota.model : '—'}</span>
              </div>

              <div className="set-row col">
                <p className="set-note">
                  余额与欠费每次打开实时取自火山引擎账单接口；token 用量按本地记账实时汇总，花费按官方单价估算（实际以火山账单为准）。
                  免费额度接口查不到实时余量，这里按初始额度和本地记账推算，免费额度用完后显示按量计费花费。
                </p>
              </div>
            </div>
          </section>

          <section className="set-sec">
            <h2>
              <Icon name="sparkle" size={15} />
              复核模型额度
            </h2>
            <div className="set-panel">
              <div className="set-row col">
                <div className="ai-free-top">
                  <span className="set-label nowrap">免费额度</span>
                  <span className="set-value">
                    {quota && quota.lite && quota.lite.free
                      ? `剩 ${wan(quota.lite.free.remaining)} / 共 ${wan(quota.lite.free.total)} token`
                      : '—'}
                  </span>
                </div>
                {quota && quota.lite && quota.lite.free && quota.lite.free.total ? (
                  <div className="ai-free-bar">
                    <i
                      style={{
                        width: `${Math.min(100, Math.round((quota.lite.free.remaining / quota.lite.free.total) * 100))}%`,
                      }}
                    />
                  </div>
                ) : null}
                <p className="set-note">
                  本地记账已用 {wan(quota?.lite?.usage?.all?.total ?? quota?.lite?.usage?.month?.total ?? 0)} token
                  （输入 {wan(quota?.lite?.usage?.all?.prompt ?? quota?.lite?.usage?.month?.prompt ?? 0)} · 输出{' '}
                  {wan(quota?.lite?.usage?.all?.completion ?? quota?.lite?.usage?.month?.completion ?? 0)}）
                </p>
                <p className="set-note">
                  估算花费 ¥{money(quota?.lite?.cost?.total ?? 0)}（超出免费额度后输入 ¥0.8 / 输出 ¥2.7 每百万 token）
                </p>
              </div>
              <div className="set-row">
                <span className="set-label">本月复核</span>
                <span className="set-value">
                  {quota && quota.lite && quota.lite.usage
                    ? `${quota.lite.usage.month.calls} 次 · ${wan(quota.lite.usage.month.total)} token`
                    : '—'}
                </span>
              </div>
              <div className="set-row">
                <span className="set-label">今天</span>
                <span className="set-value">
                  {quota && quota.lite && quota.lite.usage ? `${quota.lite.usage.today.calls} 次` : '—'}
                </span>
              </div>
              <div className="set-row">
                <span className="set-label">模型</span>
                <span className="set-value">{quota && quota.lite && quota.lite.model ? quota.lite.model : '—'}</span>
              </div>
              <div className="set-row col">
                <p className="set-note">
                  复核模型用 Lite，只在「配料表反推料汁」里读标签结构化数据做配方复核，不读图。它也有 50 万 token 免费额度，
                  超出后输入 0.8 / 输出 2.7 元每百万 token 计费；这里实时显示它单独消耗的 token 与估算花费。
                </p>
              </div>
            </div>
          </section>

          <section className="set-sec">
            <h2>
              <Icon name="image" size={15} />
              AI 配图
            </h2>
            <div className="set-panel">
              <div className="set-row col">
                <span className="set-label">配图模型 · Seedream</span>
                <div className="set-seg wide model-seg">
                  {(covers && covers.models
                    ? covers.models
                    : [
                        { id: '4.0', label: 'Seedream 4.0' },
                        { id: '5.0-flash', label: 'Seedream 5.0-flash' },
                        { id: '5.5', label: 'Seedream 5.5' },
                      ]
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={(site.imageModel || '4.0') === item.id ? 'on' : ''}
                      onClick={() => saveImageModel(item.id)}
                      disabled={busy || coverBusy || (site.imageModel || '4.0') === item.id}
                    >
                      {item.id}
                    </button>
                  ))}
                </div>
                <p className="set-note">
                  4.0 有 200 张免费额度；5.0-flash（0.12 元/张）和 5.5（输出 0.13 元/张起 + 输入 0.05 元/张）没有免费额度，账户余额不足时无法调用。
                </p>
              </div>
              <div className="set-row col">
                <span className="set-label">AI 配图</span>
                <div className="set-seg wide">
                  <button
                    type="button"
                    className={site.aiCoverEnabled !== false ? 'on' : ''}
                    onClick={() => saveAiCoverEnabled(true)}
                    disabled={busy || coverBusy || site.aiCoverEnabled !== false}
                  >
                    开启
                  </button>
                  <button
                    type="button"
                    className={site.aiCoverEnabled === false ? 'on' : ''}
                    onClick={() => saveAiCoverEnabled(false)}
                    disabled={busy || coverBusy || site.aiCoverEnabled === false}
                  >
                    停用
                  </button>
                </div>
              </div>
              <div className="set-row">
                <span className="set-label">无图菜谱</span>
                <span className="set-value">{covers ? `${covers.total} 道` : '—'}</span>
              </div>
              <div className="set-row">
                <span className="set-label">待生成</span>
                <span className="set-value">{covers ? `${covers.missing} 道` : '—'}</span>
              </div>
              {covers && covers.quota && Array.isArray(covers.quota.models)
                ? covers.quota.models.map((item) => (
                    <div className="set-row" key={`quota-${item.id}`}>
                      <span className="set-label">{item.label}</span>
                      <span className="set-value">
                        {item.freeTotal ? `剩 ${item.freeRemaining} / 共 ${item.freeTotal} 张` : '无免费额度 · 按量计费'}
                        {item.used ? ` · 已用 ${item.used} 张` : ' · 未使用'}
                        {item.cost != null ? ` · 估算花费 ¥${Number(item.cost || 0).toFixed(2)}` : ''}
                      </span>
                    </div>
                  ))
                : null}
              <div className="set-row col">
                <div className="set-actions">
                  {coverBusy ? (
                    <>
                      <button type="button" className="btn ghost" onClick={stopCoverJob}>停止</button>
                      <span className="set-value">
                        {`正在生成 ${coverJob ? coverJob.done : 0}/${coverJob ? coverJob.total : 0}${coverJob && coverJob.title ? ` · ${coverJob.title}` : ''}`}
                      </span>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="btn primary"
                      onClick={fillMissingCovers}
                      disabled={!covers || !covers.missing || site.aiCoverEnabled === false || busy}
                    >
                      一键补齐
                    </button>
                  )}
                </div>
                {coverError ? <p className="set-note auth-error">{coverError}</p> : null}
              </div>
              {covers && covers.items && covers.items.length ? (
                <div className="admin-cover-list">
                  {covers.items.map((item) => (
                    <div className="set-row" key={item.id}>
                      <span className="set-label">{item.title}</span>
                      <span className="admin-actions">
                        <span className={`admin-tag${item.hasCover ? '' : ' off'}`}>
                          {item.hasCover ? '已有 AI 图' : '无图'}
                        </span>
                        <button
                          type="button"
                          className="admin-btn strong"
                          onClick={() => regenerateCover(item)}
                          disabled={coverBusy || site.aiCoverEnabled === false || busy}
                        >
                          {item.hasCover ? '重新生成' : '生成'}
                        </button>
                      </span>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          </section>

          <section className="set-sec">
            <h2>
              <Icon name="clock" size={15} />
              频率限制
            </h2>
            <div className="set-panel">
              <div className="set-row col">
                <p className="set-note">
                  防刷用的上限，改完一分钟内生效。填 0 表示这一项不限制。
                </p>
              </div>
              {LIMIT_FIELDS.map((field) => (
                <div className="set-row" key={field.key}>
                  <span className="row-ic">
                    <Icon name={field.icon} size={16} />
                  </span>
                  <span className="set-label">
                    {field.label}
                    <span className="admin-meta">{field.unit}</span>
                  </span>
                  <input
                    className="admin-input admin-limit"
                    type="number"
                    inputMode="numeric"
                    min="0"
                    max="5000"
                    value={limits[field.key]}
                    onChange={(event) => {
                      const raw = event.target.value.replace(/\D/g, '').slice(0, 4);
                      setLimits((current) => ({ ...current, [field.key]: raw === '' ? '' : Number(raw) }));
                    }}
                    disabled={busy}
                  />
                </div>
              ))}
              <div className="set-row col">
                <div className="set-actions">
                  <button className="btn primary" onClick={saveLimits} disabled={busy}>
                    保存频率限制
                  </button>
                </div>
              </div>
            </div>
          </section>
        </>
      ) : null}

      {tab === 'site' && sitePage === 'content' ? (
        <>
          <section className="set-sec">
            <h2>
              <Icon name="info" size={15} />
              公告通知
            </h2>
            <div className="set-panel">
              {notice ? (
                <div className="set-row col notice-live">
                  <span className="set-label">正在生效</span>
                  <p className="notice-live-title">{notice.title || '（无标题）'}</p>
                  <p className="notice-live-body">{notice.body}</p>
                  <div className="set-actions">
                    <button className="btn danger" onClick={withdrawNotice} disabled={busy}>
                      撤回这条公告
                    </button>
                  </div>
                </div>
              ) : null}
              <div className="set-row col">
                <span className="set-label">标题（可不填）</span>
                <input
                  className="admin-input"
                  value={noticeTitle}
                  onChange={(event) => setNoticeTitle(event.target.value)}
                  placeholder="比如：本周暂停加菜"
                  maxLength={60}
                />
              </div>
              <div className="set-row col">
                <span className="set-label">内容</span>
                <textarea
                  className="admin-input admin-textarea"
                  value={noticeBody}
                  onChange={(event) => setNoticeBody(event.target.value)}
                  placeholder="写清楚要告诉大家什么"
                  rows={4}
                  maxLength={600}
                />
              </div>
              <div className="set-row col">
                <span className="set-label">弹窗方式</span>
                <div className="set-seg wide">
                  <button
                    type="button"
                    className={`set-seg-btn${!noticeRepeat ? ' on' : ''}`}
                    onClick={() => setNoticeRepeat(false)}
                  >
                    只显示一次
                  </button>
                  <button
                    type="button"
                    className={`set-seg-btn${noticeRepeat ? ' on' : ''}`}
                    onClick={() => setNoticeRepeat(true)}
                  >
                    每次打开都显示
                  </button>
                </div>
              </div>
              <div className="set-row col">
                <div className="set-actions">
                  <button className="btn primary" onClick={sendNotice} disabled={busy}>
                    发送公告
                  </button>
                  <button className="btn ghost" onClick={pushNotice} disabled={busy}>
                    推送到所有用户
                  </button>
                </div>
              </div>
            </div>
          </section>

          <section className="set-sec">
            <h2>
              <Icon name="settings" size={15} />
              首页运营配置
            </h2>
            <div className="set-panel">

              {siteConfigBusy ? (
                <div className="set-row col">
                  <span className="set-value">加载中…</span>
                </div>
              ) : editingSiteConfig ? (
                <div className="set-row col site-config-edit">
                  {/* 推荐位 */}
                  <div className="set-row col">
                    <span className="set-label">推荐位开关</span>
                    <div className="set-seg wide">
                      <button
                        type="button"
                        className={`set-seg-btn${siteConfigDraft.recommend.enabled ? ' on' : ''}`}
                        onClick={() =>
                          setSiteConfigDraft((d) => ({ ...d, recommend: { ...d.recommend, enabled: true } }))
                        }
                      >
                        开启
                      </button>
                      <button
                        type="button"
                        className={`set-seg-btn${!siteConfigDraft.recommend.enabled ? ' on' : ''}`}
                        onClick={() =>
                          setSiteConfigDraft((d) => ({ ...d, recommend: { ...d.recommend, enabled: false } }))
                        }
                      >
                        关闭
                      </button>
                    </div>
                  </div>
                  <div className="set-row col">
                    <span className="set-label">标题（≤40字）</span>
                    <input
                      className="admin-input"
                      value={siteConfigDraft.recommend.title || ''}
                      onChange={(e) =>
                        setSiteConfigDraft((d) => ({ ...d, recommend: { ...d.recommend, title: e.target.value.slice(0, 40) } }))
                      }
                      maxLength={40}
                      placeholder="比如：本周新菜推荐"
                    />
                  </div>
                  <div className="set-row col">
                    <span className="set-label">正文（≤200字）</span>
                    <textarea
                      className="admin-input admin-textarea"
                      value={siteConfigDraft.recommend.text || ''}
                      onChange={(e) =>
                        setSiteConfigDraft((d) => ({ ...d, recommend: { ...d.recommend, text: e.target.value.slice(0, 200) } }))
                      }
                      rows={3}
                      maxLength={200}
                      placeholder="推荐语，可不填"
                    />
                  </div>
                  <div className="set-row col">
                    <span className="set-label">跳转类型</span>
                    <div className="set-seg wide">
                      {['none', 'recipe', 'square', 'url'].map((type) => (
                        <button
                          key={type}
                          type="button"
                          className={`set-seg-btn${siteConfigDraft.recommend.actionType === type ? ' on' : ''}`}
                          onClick={() =>
                            setSiteConfigDraft((d) => ({ ...d, recommend: { ...d.recommend, actionType: type } }))
                          }
                        >
                          {type === 'none' ? '不跳转' : type === 'recipe' ? '跳菜谱' : type === 'square' ? '跳广场' : '跳链接'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="set-row col">
                    <span className="set-label">跳转值</span>
                    <input
                      className="admin-input"
                      value={siteConfigDraft.recommend.actionValue || ''}
                      onChange={(e) =>
                        setSiteConfigDraft((d) => ({ ...d, recommend: { ...d.recommend, actionValue: e.target.value } }))
                      }
                      placeholder="菜谱ID、广场或链接"
                    />
                  </div>
                  <div className="set-row col">
                    <span className="set-label">生效开始（空=不限）</span>
                    <input
                      className="admin-input"
                      type="datetime-local"
                      value={siteConfigDraft.recommend.startAt ? new Date(siteConfigDraft.recommend.startAt).toISOString().slice(0, 16) : ''}
                      onChange={(e) =>
                        setSiteConfigDraft((d) => ({ ...d, recommend: { ...d.recommend, startAt: e.target.value ? new Date(e.target.value).getTime() : 0 } }))
                      }
                    />
                  </div>
                  <div className="set-row col">
                    <span className="set-label">生效结束（空=不限）</span>
                    <input
                      className="admin-input"
                      type="datetime-local"
                      value={siteConfigDraft.recommend.endAt ? new Date(siteConfigDraft.recommend.endAt).toISOString().slice(0, 16) : ''}
                      onChange={(e) =>
                        setSiteConfigDraft((d) => ({ ...d, recommend: { ...d.recommend, endAt: e.target.value ? new Date(e.target.value).getTime() : 0 } }))
                      }
                    />
                  </div>

                  <hr className="site-config-hr" />

                  {/* 活动 */}
                  <div className="set-row col">
                    <span className="set-label">活动开关</span>
                    <div className="set-seg wide">
                      <button
                        type="button"
                        className={`set-seg-btn${siteConfigDraft.activity.enabled ? ' on' : ''}`}
                        onClick={() =>
                          setSiteConfigDraft((d) => ({ ...d, activity: { ...d.activity, enabled: true } }))
                        }
                      >
                        开启
                      </button>
                      <button
                        type="button"
                        className={`set-seg-btn${!siteConfigDraft.activity.enabled ? ' on' : ''}`}
                        onClick={() =>
                          setSiteConfigDraft((d) => ({ ...d, activity: { ...d.activity, enabled: false } }))
                        }
                      >
                        关闭
                      </button>
                    </div>
                  </div>
                  <div className="set-row col">
                    <span className="set-label">标题</span>
                    <input
                      className="admin-input"
                      value={siteConfigDraft.activity.title || ''}
                      onChange={(e) =>
                        setSiteConfigDraft((d) => ({ ...d, activity: { ...d.activity, title: e.target.value.slice(0, 40) } }))
                      }
                      maxLength={40}
                      placeholder="比如：周年庆活动"
                    />
                  </div>
                  <div className="set-row col">
                    <span className="set-label">正文</span>
                    <textarea
                      className="admin-input admin-textarea"
                      value={siteConfigDraft.activity.text || ''}
                      onChange={(e) =>
                        setSiteConfigDraft((d) => ({ ...d, activity: { ...d.activity, text: e.target.value.slice(0, 200) } }))
                      }
                      rows={3}
                      maxLength={200}
                      placeholder="活动说明，可不填"
                    />
                  </div>
                  <div className="set-row col">
                    <span className="set-label">按钮文字</span>
                    <input
                      className="admin-input"
                      value={siteConfigDraft.activity.buttonText || ''}
                      onChange={(e) =>
                        setSiteConfigDraft((d) => ({ ...d, activity: { ...d.activity, buttonText: e.target.value.slice(0, 20) } }))
                      }
                      maxLength={20}
                      placeholder="去看看"
                    />
                  </div>
                  <div className="set-row col">
                    <span className="set-label">跳转类型</span>
                    <div className="set-seg wide">
                      {['none', 'recipe', 'square', 'url'].map((type) => (
                        <button
                          key={type}
                          type="button"
                          className={`set-seg-btn${siteConfigDraft.activity.actionType === type ? ' on' : ''}`}
                          onClick={() =>
                            setSiteConfigDraft((d) => ({ ...d, activity: { ...d.activity, actionType: type } }))
                          }
                        >
                          {type === 'none' ? '不跳转' : type === 'recipe' ? '跳菜谱' : type === 'square' ? '跳广场' : '跳链接'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="set-row col">
                    <span className="set-label">跳转值</span>
                    <input
                      className="admin-input"
                      value={siteConfigDraft.activity.actionValue || ''}
                      onChange={(e) =>
                        setSiteConfigDraft((d) => ({ ...d, activity: { ...d.activity, actionValue: e.target.value } }))
                      }
                      placeholder="菜谱ID、广场或链接"
                    />
                  </div>
                  <div className="set-row col">
                    <span className="set-label">生效开始（空=不限）</span>
                    <input
                      className="admin-input"
                      type="datetime-local"
                      value={siteConfigDraft.activity.startAt ? new Date(siteConfigDraft.activity.startAt).toISOString().slice(0, 16) : ''}
                      onChange={(e) =>
                        setSiteConfigDraft((d) => ({ ...d, activity: { ...d.activity, startAt: e.target.value ? new Date(e.target.value).getTime() : 0 } }))
                      }
                    />
                  </div>
                  <div className="set-row col">
                    <span className="set-label">生效结束（空=不限）</span>
                    <input
                      className="admin-input"
                      type="datetime-local"
                      value={siteConfigDraft.activity.endAt ? new Date(siteConfigDraft.activity.endAt).toISOString().slice(0, 16) : ''}
                      onChange={(e) =>
                        setSiteConfigDraft((d) => ({ ...d, activity: { ...d.activity, endAt: e.target.value ? new Date(e.target.value).getTime() : 0 } }))
                      }
                    />
                  </div>

                  <div className="set-row col">
                    <span className="set-label">弹窗方式</span>
                    <div className="set-seg wide">
                      <button
                        type="button"
                        className={`set-seg-btn${siteConfigDraft.activity.once !== false ? ' on' : ''}`}
                        onClick={() => setSiteConfigDraft((d) => ({ ...d, activity: { ...d.activity, once: true } }))}
                      >
                        只显示一次
                      </button>
                      <button
                        type="button"
                        className={`set-seg-btn${siteConfigDraft.activity.once === false ? ' on' : ''}`}
                        onClick={() => setSiteConfigDraft((d) => ({ ...d, activity: { ...d.activity, once: false } }))}
                      >
                        每次打开都显示
                      </button>
                    </div>
                  </div>

                  <div className="set-row col">
                    <div className="set-actions">
                      <button className="btn primary" onClick={saveSiteConfig} disabled={siteConfigSaveBusy}>
                        {siteConfigSaveBusy ? '保存中…' : '保存配置'}
                      </button>
                      <button className="btn ghost" onClick={() => { setEditingSiteConfig(false); setSiteConfigDraft(null); setError(''); }}>
                        取消
                      </button>
                    </div>
                  </div>
                </div>
              ) : siteConfig ? (
                <>
                  <div className="set-row col">
                    <span className="set-label">推荐位</span>
                    <span className="set-value">
                      {siteConfig.recommend?.enabled ? `开启：${siteConfig.recommend.title || '(无标题)'}` : '关闭'}
                    </span>
                  </div>
                  <div className="set-row col">
                    <span className="set-label">活动</span>
                    <span className="set-value">
                      {siteConfig.activity?.enabled
                        ? `开启：${siteConfig.activity.title || '(无标题)'}（${siteConfig.activity.once === false ? '每次打开都显示' : '只显示一次'}）`
                        : '关闭'}
                    </span>
                  </div>
                  <div className="set-row col">
                    <span className="set-label">版本</span>
                    <span className="set-value">{siteConfig.version || '—'}</span>
                  </div>
                  <div className="set-row col">
                    <span className="set-label">生效时间</span>
                    <span className="set-value">
                      {siteConfig.updatedAt ? new Date(siteConfig.updatedAt).toLocaleString('zh-CN') : '—'}
                    </span>
                  </div>
                  <div className="set-row col">
                    <div className="set-actions">
                      <button className="btn primary" onClick={editSiteConfig}>编辑配置</button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="set-row col">
                  <span className="set-value">暂无配置，由后端下发</span>
                  <button className="btn primary" onClick={editSiteConfig} style={{ marginTop: 8 }}>
                    新建配置
                  </button>
                </div>
              )}
              {error && <p className="set-note auth-error">{error}</p>}
            </div>
          </section>

        </>
      ) : null}

      {tab === 'site' && sitePage === 'carousel' ? <CarouselAdminPage /> : null}
      {tab === 'site' && sitePage === 'update' ? <UpdateAdminPage /> : null}

      {confirm ? (
        <Portal>
          <div className="sheet-mask" onClick={() => setConfirm(null)} aria-hidden="true" />
          <div className="sheet" role="dialog" aria-label="确认">
            <p className="sheet-title">{confirm.title}</p>
            <p className="admin-confirm-text">{confirm.text}</p>
            <button
              type="button"
              className="btn danger sure admin-confirm-ok"
              onClick={async () => {
                const job = confirm.job;
                setConfirm(null);
                await job();
              }}
            >
              确认
            </button>
            <button type="button" className="sheet-action" onClick={() => setConfirm(null)}>
              取消
            </button>
          </div>
        </Portal>
      ) : null}

      {editing ? (
        <UserEditor
          user={editing}
          titles={site.titles.length ? site.titles : []}
          onClose={() => setEditing(null)}
          onSaved={async (message) => {
            setEditing(null);
            await load();
            flash(message);
          }}
        />
      ) : null}
    </div>
  );
}

// 用户详情编辑：昵称、用户名、密码、头像、积分、称号、审核状态。
function UserEditor({ user, titles, onClose, onSaved }) {
  const [nick, setNick] = useState(user.nick || '');
  const [username, setUsername] = useState(user.username || '');
  const [password, setPassword] = useState('');
  const [points, setPoints] = useState(String(user.points ?? 0));
  const [title, setTitle] = useState(user.title || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await adminPatchUser(user.id, {
        nick: nick.trim(),
        username: username.trim(),
        password: password || undefined,
        points: Number(points) || 0,
        title,
      });
      haptic('success');
      onSaved('资料已更新');
    } catch (err) {
      setError((err && err.message) || '没保存成功');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Portal>
      <div className="sheet-mask" onClick={onClose} aria-hidden="true" />
      <div className="sheet admin-editor" role="dialog" aria-label="管理用户">
        <p className="sheet-title">管理 @{user.username}</p>

        <label className="field prof-field admin-field">
          <span>昵称</span>
          <input value={nick} onChange={(event) => setNick(event.target.value)} maxLength={16} />
        </label>
        <label className="field prof-field admin-field">
          <span>用户名（登录用）</span>
          <input value={username} onChange={(event) => setUsername(event.target.value)} maxLength={24} />
        </label>
        <label className="field prof-field admin-field">
          <span>新密码（不改就留空）</span>
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="至少 6 位"
          />
        </label>
        <label className="field prof-field admin-field">
          <span>积分</span>
          <input
            type="number"
            inputMode="numeric"
            value={points}
            onChange={(event) => setPoints(event.target.value)}
          />
        </label>

        <div className="admin-titles">
          <span>称号</span>
          <div className="admin-title-list">
            <button type="button" className={`chip${title ? '' : ' on'}`} onClick={() => setTitle('')}>
              不戴
            </button>
            {titles.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`chip${title === item.name ? ' on' : ''}`}
                onClick={() => setTitle(item.name)}
              >
                {item.name}
                {item.admin_only ? ' · 管' : ''}
              </button>
            ))}
          </div>
        </div>

        {error ? <p className="auth-error">{error}</p> : null}

        <button type="button" className="btn primary admin-editor-save" onClick={submit} disabled={busy}>
          {busy ? '保存中…' : '保存'}
        </button>
        <button type="button" className="sheet-action" onClick={onClose}>
          取消
        </button>
      </div>
    </Portal>
  );
}

function slideImageSrc(image) {
  const value = String(image || '').trim();
  if (!value) return '';
  if (/^https?:\/\//.test(value)) return value;
  return `/api/photos/${value}`;
}

function CarouselAdminPage() {
  const [slides, setSlides] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [uploading, setUploading] = useState(-1);
  const [pushingIdx, setPushingIdx] = useState(-1);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await adminGetCarousel();
      setSlides((data && data.carousel) || []);
      setError('');
    } catch (err) {
      setError((err && err.message) || '轮播配置加载失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const updateSlide = (idx, patch) => {
    setSlides((list) => list.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const uploadImage = async (file, idx) => {
    if (!file || uploading >= 0) return;
    setUploading(idx);
    setError('');
    try {
      const photo = await preparePhoto(file);
      const url = await uploadPhoto({ blob: photo.blob, thumb: photo.thumb });
      updateSlide(idx, { image: url });
    } catch (err) {
      setError((err && err.message) || '图片上传失败');
    } finally {
      setUploading(-1);
    }
  };

  const save = async () => {
    if (saving) return;
    setSaving(true);
    setError('');
    setStatus('');
    try {
      const data = await adminSaveCarousel({ carousel: slides });
      setSlides((data && data.carousel) || []);
      setStatus('轮播配置已保存');
    } catch (err) {
      setError((err && err.message) || '保存失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <section className="set-sec">
        <h2>
          <Icon name="image" size={15} />
          广场活动轮播
        </h2>
        <div className="set-panel">
          {error ? <p className="set-note auth-error">{error}</p> : null}
          {status ? <p className="set-note">{status}</p> : null}
          {loading ? (
            <div className="set-row col"><span className="set-value">加载中…</span></div>
          ) : (
            <div className="set-row col site-config-edit">
              {slides.length === 0 ? <span className="set-value">暂无轮播图，点下方按钮添加</span> : null}
              {slides.map((slide, idx) => (
                <div key={slide.id || idx} style={{ border: '1px solid var(--line, #ececec)', borderRadius: 12, padding: 12, marginBottom: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <span className="set-label" style={{ flex: 1 }}>第 {idx + 1} 张轮播图</span>
                    <button type="button" className={`set-seg-btn${slide.enabled !== false ? ' on' : ''}`} onClick={() => updateSlide(idx, { enabled: slide.enabled === false })}>
                      {slide.enabled !== false ? '已启用' : '已停用'}
                    </button>
                    <button type="button" className="btn ghost" onClick={async () => {
                      if (pushingIdx >= 0) return;
                      setPushingIdx(idx); setError(''); setStatus('');
                      try {
                        await adminPushCarousel(slide.id);
                        setStatus(`「${slide.title || '活动'}」已推送到所有用户的通知中心`);
                      } catch (err) {
                        setError((err && err.message) || '推送失败');
                      } finally { setPushingIdx(-1); }
                    }} disabled={pushingIdx >= 0}>
                      {pushingIdx === idx ? '推送中…' : '推送给所有用户'}
                    </button>
                    <button type="button" className="btn ghost" onClick={() => setSlides((list) => list.filter((_, i) => i !== idx))}>删除</button>
                  </div>
                  <div style={{ height: 130, borderRadius: 12, overflow: 'hidden', background: 'var(--paper-deep, #f0ebe2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {slideImageSrc(slide.image) ? <img src={slideImageSrc(slide.image)} alt="轮播图" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <span className="set-value">暂无封面图</span>}
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <label className="btn ghost" style={{ cursor: 'pointer', margin: 0 }}>
                      拍照
                      <input type="file" accept="image/*" capture="environment" style={{ display: 'none' }} onChange={(e) => { const file = e.target.files && e.target.files[0]; e.target.value = ''; if (file) uploadImage(file, idx); }} />
                    </label>
                    <label className="btn ghost" style={{ cursor: 'pointer', margin: 0 }}>
                      相册选择
                      <input type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => { const file = e.target.files && e.target.files[0]; e.target.value = ''; if (file) uploadImage(file, idx); }} />
                    </label>
                    {slide.image ? <button type="button" className="btn ghost" onClick={() => updateSlide(idx, { image: '' })}>移除图片</button> : null}
                    {uploading === idx ? <span className="set-value">上传中…</span> : null}
                  </div>
                  <input className="admin-input" value={slide.tag || ''} maxLength={12} placeholder="顶部小标签（如 本周活动）" onChange={(e) => updateSlide(idx, { tag: e.target.value.slice(0, 12) })} />
                  <input className="admin-input" value={slide.title || ''} maxLength={30} placeholder="主标题（如 暖冬下饭季）" onChange={(e) => updateSlide(idx, { title: e.target.value.slice(0, 30) })} />
                  <input className="admin-input" value={slide.subtitle || ''} maxLength={60} placeholder="副标题（如 精选 12 道热菜）" onChange={(e) => updateSlide(idx, { subtitle: e.target.value.slice(0, 60) })} />
                  <textarea className="admin-input admin-textarea" rows={4} value={slide.content || ''} maxLength={1000} placeholder="活动介绍正文（点开轮播后显示的内容）" onChange={(e) => updateSlide(idx, { content: e.target.value.slice(0, 1000) })} />
                </div>
              ))}
              <button type="button" className="btn ghost" disabled={slides.length >= 5} onClick={() => setSlides((list) => list.length >= 5 ? list : [...list, { id: `slide-${Date.now()}`, enabled: true, tag: '', title: '', subtitle: '', content: '', image: '' }])}>
                添加轮播图（{slides.length}/5）
              </button>
              <p className="set-note">点击轮播图会打开活动介绍页，不会跳到菜谱或外部链接；封面图可直接拍照或从相册选择。</p>
              <div className="set-actions">
                <button className="btn primary" onClick={save} disabled={saving}>{saving ? '保存中…' : '保存轮播配置'}</button>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function UpdateAdminPage() {
  const [draft, setDraft] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  useEffect(() => {
    let alive = true;
    adminSetSettings({}).then((data) => {
      if (!alive) return;
      const u = (data && data.appUpdate) || {};
      setDraft({
        latest: u.latest || '2.0.6',
        min: u.min || '2.0.0',
        force: !!u.force,
        notes: (u.notes || []).join('\n'),
        androidUrl: u.androidUrl || '',
        iosUrl: u.iosUrl || '',
      });
    }).catch((err) => {
      if (alive) setError((err && err.message) || '加载失败');
    }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  const save = async () => {
    if (!draft || saving) return;
    setSaving(true); setError(''); setStatus('');
    try {
      const data = await adminSetSettings({
        appUpdate: {
          latest: draft.latest.trim(),
          min: draft.min.trim(),
          force: !!draft.force,
          notes: draft.notes.split('\n').map((n) => n.trim()).filter(Boolean),
          androidUrl: draft.androidUrl.trim(),
          iosUrl: draft.iosUrl.trim(),
        },
      });
      if (data && data.appUpdate) {
        const u = data.appUpdate;
        setDraft({
          latest: u.latest || '', min: u.min || '2.0.0', force: !!u.force,
          notes: (u.notes || []).join('\n'), androidUrl: u.androidUrl || '', iosUrl: u.iosUrl || '',
        });
      }
      setStatus('版本更新配置已保存');
    } catch (err) {
      setError((err && err.message) || '保存失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <section className="set-sec">
        <h2>
          <Icon name="clock" size={15} />
          版本更新与强制更新
        </h2>
        <div className="set-panel">
          {error ? <p className="set-note auth-error">{error}</p> : null}
          {status ? <p className="set-note">{status}</p> : null}
          {loading || !draft ? (
            <div className="set-row col"><span className="set-value">加载中…</span></div>
          ) : (
            <div className="set-row col site-config-edit">
              <div className="set-row col">
                <span className="set-label">最新版本号（如 2.0.6）</span>
                <input className="admin-input" value={draft.latest} onChange={(e) => setDraft((d) => ({ ...d, latest: e.target.value.trim() }))} />
              </div>
              <div className="set-row col">
                <span className="set-label">最低支持版本（低于此版本必须更新）</span>
                <input className="admin-input" value={draft.min} onChange={(e) => setDraft((d) => ({ ...d, min: e.target.value.trim() }))} />
              </div>
              <div className="set-row col">
                <span className="set-label">强制更新（仅 Android 生效）</span>
                <div className="set-seg wide">
                  <button type="button" className={`set-seg-btn${!draft.force ? ' on' : ''}`} onClick={() => setDraft((d) => ({ ...d, force: false }))}>普通更新</button>
                  <button type="button" className={`set-seg-btn${draft.force ? ' on' : ''}`} onClick={() => setDraft((d) => ({ ...d, force: true }))}>强制更新（仅 Android）</button>
                </div>
              </div>
              <div className="set-row col">
                <span className="set-label">更新内容（每行一条）</span>
                <textarea className="admin-input admin-textarea" rows={5} value={draft.notes} onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))} />
              </div>
              <div className="set-row col">
                <span className="set-label">安卓下载地址</span>
                <input className="admin-input" value={draft.androidUrl} onChange={(e) => setDraft((d) => ({ ...d, androidUrl: e.target.value }))} />
              </div>
              <div className="set-row col">
                <span className="set-label">iOS 下载地址</span>
                <input className="admin-input" value={draft.iosUrl} onChange={(e) => setDraft((d) => ({ ...d, iosUrl: e.target.value }))} />
              </div>
              <p className="set-note">iOS 只会弹出普通更新提示，强制更新只对 Android 生效。</p>
              <div className="set-actions">
                <button className="btn primary" onClick={save} disabled={saving}>{saving ? '保存中…' : '保存更新配置'}</button>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
