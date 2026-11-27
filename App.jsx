import { Component, useCallback, useEffect, useRef, useState } from 'react';
import './style.css';
import './wechat.css';
import TabBar from './components/TabBar.jsx';
import { forgetImage } from './components/Photo.jsx';
import { asText, copyText } from './lib/format.js';
import { allRecipes, deleteImages, deleteRecipe, putImage, putRecipe, uid } from './lib/db.js';
import { SEED_RECIPES } from './lib/seed.js';
import { useUiStyle } from './lib/ui.js';
import Detail from './screens/Detail.jsx';
import Editor from './screens/Editor.jsx';
import Library from './screens/Library.jsx';
import Scan from './screens/Scan.jsx';
import Settings from './screens/Settings.jsx';

const byUpdated = (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0);

class Guard extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="crash">
          <h1>页面出了点问题</h1>
          <p>{String(this.state.error && this.state.error.message)}</p>
          <button className="btn primary" onClick={() => this.setState({ error: null })}>再试一次</button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [recipes, setRecipes] = useState(null);
  const [view, setView] = useState({ name: 'library' });
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState('');
  const [toast, setToast] = useState('');
  const [offline, setOffline] = useState(false);
  const uiStyle = useUiStyle();
  // 每一页各记一个滚动位置，来回切标签还能回到原处。
  const scrolls = useRef({});
  // 编辑页、识别页在离开前的确认，由页面自己注册进来。
  const leaveGuard = useRef(null);
  const toastTimer = useRef(null);

  const notify = useCallback((message) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2400);
  }, []);

  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        let list = await allRecipes();
        if (!list.length && !localStorage.getItem('recipes.seeded')) {
          localStorage.setItem('recipes.seeded', '1');
          for (const recipe of SEED_RECIPES) await putRecipe(recipe);
          list = await allRecipes();
        }
        if (alive) setRecipes(list.sort(byUpdated));
      } catch (error) {
        console.warn('[storage]', error);
        if (alive) {
          setOffline(true);
          setRecipes([]);
        }
      }
    })();
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const target = scrolls.current[view.name] || 0;
    const frame = requestAnimationFrame(() => window.scrollTo(0, target));
    return () => cancelAnimationFrame(frame);
  }, [view]);

  // 换页之前记下这一页滚到哪儿了，切回来还停在原处。
  const go = (next) => {
    scrolls.current[view.name] = window.scrollY;
    setView(next);
  };

  const openDetail = (id) => {
    scrolls.current.detail = 0;
    go({ name: 'detail', id });
  };

  const back = () => go({ name: 'library' });

  const openEditor = (initial, from) => {
    scrolls.current.editor = 0;
    go({ name: 'editor', initial, from: from || { name: 'library' } });
  };

  // 当前页面属于哪个标签：详情算「菜谱」，从详情进来编辑也算「菜谱」。
  const activeTab = (() => {
    if (view.name === 'library' || view.name === 'detail') return 'library';
    if (view.name === 'scan') return 'scan';
    if (view.name === 'settings') return 'settings';
    if (view.name === 'editor') {
      const from = (view.from && view.from.name) || 'library';
      if (from === 'detail') return 'library';
      if (from === 'scan') return 'scan';
      return 'new';
    }
    return 'library';
  })();

  const tabRoot = {
    library: { name: 'library' },
    scan: { name: 'scan', from: { name: 'library' } },
    settings: { name: 'settings' },
  };

  const atTabRoot = (tab) => {
    if (tab === 'library') return view.name === 'library';
    if (tab === 'scan') return view.name === 'scan';
    if (tab === 'settings') return view.name === 'settings';
    return view.name === 'editor' && activeTab === 'new';
  };

  // 编辑一半就切走会丢内容，交给编辑页自己问一句。
  const mayLeave = () => (leaveGuard.current ? leaveGuard.current() : true);

  const goTab = (tab) => {
    if (atTabRoot(tab)) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (!mayLeave()) return;
    if (tab === 'new') openEditor({ photos: [] });
    else go(tabRoot[tab]);
  };

  const current = view.name === 'detail' ? recipes.find((recipe) => recipe.id === view.id) : null;

  const save = async (draft) => {
    const imageIds = [];
    for (const photo of draft.photos || []) {
      if (photo.id) {
        imageIds.push(photo.id);
        continue;
      }
      if (!photo.blob) continue;
      const id = uid();
      await putImage({ id, blob: photo.blob, thumb: photo.thumb || photo.blob, w: photo.width, h: photo.height, createdAt: Date.now() });
      imageIds.push(id);
    }

    const now = Date.now();
    const recipe = {
      id: draft.id || uid(),
      title: draft.title || '未命名菜谱',
      ingredients: draft.ingredients || [],
      steps: draft.steps || [],
      tags: draft.tags || [],
      notes: draft.notes || '',
      servings: draft.servings || '',
      time: draft.time || '',
      imageIds,
      createdAt: draft.createdAt || now,
      updatedAt: now,
    };
    await putRecipe(recipe);

    const removed = (draft.originalImageIds || []).filter((id) => !imageIds.includes(id));
    if (removed.length) {
      try {
        await deleteImages(removed);
      } catch (error) {
        console.warn('[storage]', error);
      }
      removed.forEach(forgetImage);
    }

    const wasEdit = Boolean(draft.id);
    setRecipes((list) => [recipe, ...(list || []).filter((item) => item.id !== recipe.id)]);
    setView({ name: 'detail', id: recipe.id });
    notify(wasEdit ? '已保存修改' : '已存进菜谱库');
  };

  const remove = async (recipe) => {
    try {
      await deleteRecipe(recipe);
      (recipe.imageIds || []).forEach(forgetImage);
      setRecipes((list) => (list || []).filter((item) => item.id !== recipe.id));
      setView({ name: 'library' });
      notify('已删除');
    } catch (error) {
      notify(error.message || '删除失败，请再试一次');
    }
  };

  const copy = async (recipe) => {
    const ok = await copyText(asText(recipe));
    notify(ok ? '菜谱文字已复制' : '复制失败，可以长按选中文字');
  };

  // 导入备份后重新读一遍数据库，菜谱库马上就是新的。
  const reload = async () => {
    const list = await allRecipes();
    setRecipes(list.sort(byUpdated));
  };

  if (recipes === null) {
    return (
      <div className="splash">
        <span className="splash-mark">菜</span>
        <p>正在打开菜谱库…</p>
      </div>
    );
  }

  return (
    <Guard>
      <div className="app">
        {view.name === 'library' ? (
          <Library
            recipes={recipes}
            query={query}
            onQuery={setQuery}
            tag={tag}
            onTag={setTag}
            onOpen={openDetail}
            onCreate={() => openEditor({ photos: [] })}
            onScan={() => go({ name: 'scan', from: { name: 'library' } })}
            onSettings={() => go({ name: 'settings' })}
            offline={offline}
            uiStyle={uiStyle}
          />
        ) : null}

        {view.name === 'detail' && current ? (
          <Detail
            key={current.id}
            recipe={current}
            onBack={back}
            onEdit={() => openEditor({ ...current, photos: (current.imageIds || []).map((id) => ({ id, key: id })) }, { name: 'detail', id: current.id })}
            onDelete={() => remove(current)}
            onCopy={() => copy(current)}
          />
        ) : null}

        {view.name === 'editor' ? (
          <Editor
            initial={view.initial}
            banner={view.initial.banner}
            warnings={view.initial.warnings}
            rawText={view.initial.rawText}
            leaveGuard={leaveGuard}
            onCancel={() => setView(view.from || { name: 'library' })}
            onSave={save}
          />
        ) : null}

        {view.name === 'scan' ? (
          <Scan
            leaveGuard={leaveGuard}
            onBack={back}
            onParsed={(draft, rawText, warnings) =>
              setView({
                name: 'editor',
                initial: { ...draft, rawText, warnings, banner: rawText ? '已从照片识别，请核对' : '已整理成菜谱，请核对' },
                from: { name: 'scan' },
              })
            }
          />
        ) : null}

        {view.name === 'settings' ? (
          <Settings recipes={recipes} onBack={back} onImported={reload} />
        ) : null}

        {view.name === 'detail' && !current ? (
          <div className="empty">
            <h2>这条菜谱不见了</h2>
            <button className="btn primary" onClick={back}>回到菜谱库</button>
          </div>
        ) : null}

        <TabBar active={activeTab} onSelect={goTab} />

        {toast ? <div className="toast" role="status">{toast}</div> : null}
      </div>
    </Guard>
  );
}
