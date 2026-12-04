import { Fragment, useState } from 'react';
import Icon from '../components/Icons.jsx';
import ShoppingShareSheet from '../components/ShoppingShareSheet.jsx';
import SubstituteList from '../components/SubstituteList.jsx';
import Portal from '../components/Portal.jsx';
import { useLongPress } from '../components/longPress.js';
import { findSubstitutes } from '../lib/substitute.js';
import { addItem, clearDone, listItems, removeItem, toggleItem, updateItem, useShoppingList } from '../lib/shopping.js';

// 购物清单页：主料 / 调料 两段，圆形勾选框，长按改用量 / 改分组 / 删除。
// 清单是独立数据（lib/shopping.js），菜谱删了清单还在（C9）。
// 有替换建议的条目右侧有「换」标记，点开行内展开；没建议的不显示标记（规格 3）。

const GROUPS = [
  { id: 'main', label: '主料' },
  { id: 'seasoning', label: '调料' },
];

function ItemRow({ item, onEdit }) {
  const longPress = useLongPress(() => onEdit(item));
  const [subOpen, setSubOpen] = useState(false);
  const hasSubs = findSubstitutes(item.name).length > 0;
  return (
    <Fragment key={item.id}>
      <li className={`shop-item${item.done ? ' done' : ''}`}>
        <button
          type="button"
          className="shop-check"
          onClick={() => toggleItem(item.id)}
          aria-label={item.done ? '取消勾选' : '买到了'}
          aria-pressed={item.done}
        >
          {item.done ? <Icon name="check" size={14} width={2.6} /> : null}
        </button>
        <button type="button" className="shop-main" {...longPress} aria-label={`长按编辑 ${item.name}`}>
          <span className="shop-name">{item.name}</span>
          {item.amount ? <span className="shop-amount">{item.amount}</span> : null}
        </button>
        {hasSubs ? (
          <button
            type="button"
            className="ing-swap"
            onClick={() => setSubOpen(!subOpen)}
            aria-expanded={subOpen}
            aria-label={`查看 ${item.name} 的替代`}
          >
            换
          </button>
        ) : null}
      </li>
      {subOpen && hasSubs ? (
        <li className="shop-sub">
          <SubstituteList name={item.name} />
        </li>
      ) : null}
    </Fragment>
  );
}

export default function Shopping({ recipes = [], onNotify = () => {} }) {
  const items = useShoppingList();
  const [editing, setEditing] = useState(null);
  const [adding, setAdding] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [draftAmount, setDraftAmount] = useState('');
  const [draftGroup, setDraftGroup] = useState('');

  const total = items.length;
  const doneCount = items.filter((item) => item.done).length;

  const openEdit = (item) => {
    setEditing({ ...item });
    setDraftAmount(item.amount || '');
    setDraftGroup(item.group || 'main');
  };

  const submitAdd = () => {
    if (!draftName.trim()) return;
    addItem({ name: draftName, amount: draftAmount, group: draftGroup || undefined });
    setDraftName('');
    setDraftAmount('');
    setDraftGroup('');
    setAdding(false);
  };

  return (
    <div className="shopping screen-enter">
      <header className="bar">
        {items.length ? (
          <button className="round plain" onClick={() => setShareOpen(true)} aria-label="分享购物清单">
            <Icon name="share" size={19} />
          </button>
        ) : (
          <span className="bar-side" />
        )}
        <strong>购物清单</strong>
        <button className="round plain" onClick={() => setAdding((value) => !value)} aria-label="手动添加一项">
          <Icon name="plus" size={20} />
        </button>
      </header>

      {adding ? (
        <div className="shop-add">
          <input
            className="shop-add-name"
            value={draftName}
            onChange={(event) => setDraftName(event.target.value)}
            placeholder="食材名，如 五花肉"
            enterKeyHint="done"
          />
          <input
            className="shop-add-amount"
            value={draftAmount}
            onChange={(event) => setDraftAmount(event.target.value)}
            placeholder="用量"
          />
          <div className="set-seg shop-add-group" role="group" aria-label="分组">
            {GROUPS.map((group) => (
              <button
                key={group.id}
                type="button"
                className={(draftGroup || 'auto') === group.id ? 'on' : ''}
                onClick={() => setDraftGroup(group.id)}
                aria-pressed={draftGroup === group.id}
              >
                {group.label}
              </button>
            ))}
          </div>
          <div className="shop-add-actions">
            <button type="button" className="btn primary" onClick={submitAdd} disabled={!draftName.trim()}>
              加进去
            </button>
            <button type="button" className="btn ghost" onClick={() => setAdding(false)}>
              取消
            </button>
          </div>
        </div>
      ) : null}

      {total ? (
        GROUPS.map((group) => {
          // 分组过滤：不是调料就归主料，避免未知分组在两段都不出现（规格第 7 节）。
          const groupItems = items.filter((item) => (group.id === 'seasoning' ? item.group === 'seasoning' : item.group !== 'seasoning'));
          if (!groupItems.length) return null;
          return (
            <section key={group.id} className="shop-sec">
              <h2>{group.label}</h2>
              <ul className="shop-list">
                {groupItems.map((item) => (
                  <ItemRow key={item.id} item={item} onEdit={openEdit} />
                ))}
              </ul>
            </section>
          );
        })
      ) : (
        <div className="empty small">
          <span className="empty-mark">
            <Icon name="basket" size={44} width={1.6} />
          </span>
          <h2>清单还是空的</h2>
          <p>在菜谱详情页点食材旁的「＋」，或长按列表里的菜，就能把要买的凑成一张单子。</p>
        </div>
      )}

      {total ? (
        <footer className="shop-foot">
          <p>
            共 <b>{total}</b> 项，已买 <b>{doneCount}</b> 项
          </p>
          {doneCount ? (
            <button type="button" className="text-btn" onClick={clearDone}>
              清空已买
            </button>
          ) : null}
        </footer>
      ) : null}

      {editing ? (
        <Portal>
          <div className="sheet-mask" onClick={() => setEditing(null)} aria-hidden="true" />          <div className="sheet" role="dialog" aria-label="编辑清单项">
            <p className="sheet-title">{editing.name}</p>
            <div className="sheet-field">
              <label htmlFor="shop-amount">用量</label>
              <input
                id="shop-amount"
                value={draftAmount}
                onChange={(event) => setDraftAmount(event.target.value)}
                placeholder="如 500 克 / 适量"
              />
            </div>
            <div className="sheet-field">
              <span className="sheet-label">分组</span>
              <div className="set-seg wide" role="group" aria-label="分组">
                {GROUPS.map((group) => (
                  <button
                    key={group.id}
                    type="button"
                    className={draftGroup === group.id ? 'on' : ''}
                    onClick={() => setDraftGroup(group.id)}
                    aria-pressed={draftGroup === group.id}
                  >
                    {group.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="sheet-actions">
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  updateItem(editing.id, { amount: draftAmount, group: draftGroup });
                  setEditing(null);
                }}
              >
                保存
              </button>
              <button
                type="button"
                className="btn danger"
                onClick={() => {
                  removeItem(editing.id);
                  setEditing(null);
                }}
              >
                删除这项
              </button>
              <button type="button" className="btn ghost" onClick={() => setEditing(null)}>
                取消
              </button>
            </div>
          </div>
        </Portal>
      ) : null}

      {shareOpen ? (
        <ShoppingShareSheet items={items} recipes={recipes} onClose={() => setShareOpen(false)} notify={onNotify} />
      ) : null}
    </div>
  );
}
