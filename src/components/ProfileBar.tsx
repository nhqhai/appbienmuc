import React, { useEffect, useRef, useState } from 'react';
import { Plus, Pencil, Trash2, ChevronRight, Check, X } from 'lucide-react';
import { LearnerProfile, profileSubtreeIds } from '../utils/suffixLearnerStorage';
import { MINI } from '../miniMode';
import { chaOf, chaList, findAgencyNode, isChaNode } from '../utils/placeDistrict';

/**
 * Thanh "Bộ học" luôn hiển thị trên đầu trang. Các bộ học xếp thành CÂY nhiều cấp, vd:
 *   Bến Tre  ›  Mỏ Cày Bắc  ›  Văn phòng / Ban chỉ đạo …
 *   • Ô CHA liệt kê các đơn vị (Bến Tre, Mỏ Cày Bắc, …) — chọn đơn vị nào thì đơn vị đó là TÁC GIẢ của hồ sơ.
 *   • Ô CON liệt kê các bộ trực thuộc đơn vị đang chọn (huyện của tỉnh, phòng ban của huyện…) — bộ con là PHÒNG BAN.
 *   • Tên bộ cha có tên huyện (hoặc bộ cha của nó có) → bộ sửa địa danh ưu tiên xã, ấp của huyện đó.
 * Thêm / đổi tên / xoá / đổi chỗ trong cây làm ngay tại đây.
 */
export interface ProfileBarActions {
  profiles: LearnerProfile[];
  activeId: string;
  onSwitch: (id: string, chaId?: string) => void;
  /** group = tạo đơn vị (hiện ở ô Cha). */
  onCreate: (name: string, parentId?: string, group?: boolean) => void;
  /** Đơn vị đang chọn ở ô Cha (nếu có). */
  chaId?: string;
  onRename: (id: string, name: string) => void;
  onMove: (id: string, parentId: string | undefined) => void;
  onRemove: (id: string) => void;
  /** Chữ đang có ở ô Tác giả / Phòng ban của hồ sơ. */
  /** Tự tạo bộ học (cha/con) + thêm ký hiệu vào bộ khi bấm Thêm dòng. */
  autoCreate?: boolean;
  onToggleAuto?: (on: boolean) => void;
  authorText?: string;
  deptText?: string;
  /** Đổi sang bộ khớp chữ đã gõ mà KHÔNG sửa ô Tác giả / Phòng ban. */
  onSwitchQuiet?: (id: string, chaId?: string) => void;
  /** Tạo bộ cha (+ bộ con) đúng theo chữ đã gõ; bộ đã có thì dùng lại. */
  onCreatePath?: (agency: string, dept: string) => void;
}

type Level = 'parent' | 'child';
type Edit = { level: Level; kind: 'add' | 'rename' | 'delete' } | null;

const SELECT_CLS =
  'max-w-[230px] px-2 py-1.5 rounded-lg text-xs font-semibold bg-chrome-800 text-amber-200 border border-amber-400/60 cursor-pointer focus:outline-none focus:ring-1 focus:ring-amber-300';
const ICON_BTN =
  'p-1.5 rounded-md bg-chrome-800 hover:bg-chrome-700 text-chrome-100 border border-chrome-600 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';
const INPUT_CLS = 'px-2 py-1 rounded-md text-xs bg-white text-slate-900 border border-amber-400/70 w-52 focus:outline-none focus:ring-1 focus:ring-amber-300';

const ProfileBarFull: React.FC<{ actions: ProfileBarActions }> = ({ actions }) => {
  const { profiles, activeId } = actions;
  const [edit, setEdit] = useState<Edit>(null);
  const [text, setText] = useState('');

  const byId = new Map(profiles.map((p) => [p.id, p]));
  const active = byId.get(activeId);
  const cha = chaOf({ profiles, active: activeId, cha: actions.chaId }) ?? profiles[0];
  // Bộ Con = các bộ TRỰC THUỘC đơn vị đang chọn (A → Z tiếng Việt)
  const collator = new Intl.Collator('vi', { sensitivity: 'base', numeric: true });
  const children = profiles.filter((p) => p.parentId === cha?.id).sort((a, b) => collator.compare(a.name, b.name));
  // Bộ đang chọn nằm sâu hơn một cấp dưới Cha: ô Con hiện bộ trực thuộc chứa nó
  const conValue = (() => {
    let cur = active;
    for (let i = 0; cur && i < 30; i++) { if (cur.parentId === cha?.id) return cur.id; cur = cur.parentId ? byId.get(cur.parentId) : undefined; }
    return cha?.id ?? '';
  })();
  const chaOptions = chaList(profiles);
  const childSelected = !!active && !!cha && active.id !== cha.id;
  // Các bộ mà bộ đang chọn có thể nằm vào (cả cây, mọi cấp; trừ chính nó và các bộ con cháu của nó), xếp A → Z theo từng cấp
  const moveOptions: Array<LearnerProfile & { depth: number }> = [];
  if (active) {
    const own = new Set(profileSubtreeIds(profiles, active.id));
    const walkAll = (parent: string | undefined, depth: number) => {
      profiles
        .filter((p) => (p.parentId || undefined) === parent && !own.has(p.id))
        .sort((a, b) => collator.compare(a.name, b.name))
        .forEach((p) => { moveOptions.push({ ...p, depth }); walkAll(p.id, depth + 1); });
    };
    walkAll(undefined, 0);
  }

  // ---- Khớp chữ gõ ở ô Tác giả / Phòng ban với bộ học (chờ gõ xong ~1 giây mới xét) ----
  const normS = (t: string) => t.normalize('NFC').replace(/[\s\u00A0]+/g, ' ').trim().toLowerCase();
  const [chip, setChip] = useState<{ agency: string; dept: string; label: string } | null>(null);
  const [dismissed, setDismissed] = useState('');
  const [blurTick, setBlurTick] = useState(0);
  useEffect(() => {
    // Rời ô Tác giả / Phòng ban = gõ xong → mới xét (tránh đoán khi đang gõ dở / còn chữ gợi ý chưa nhận)
    const onOut = (e: FocusEvent) => {
      const id = (e.target as HTMLElement | null)?.id;
      if (id === 'input-default-author' || id === 'input-default-author-dept') setBlurTick((n) => n + 1);
    };
    window.addEventListener('focusout', onOut);
    return () => window.removeEventListener('focusout', onOut);
  }, []);
  const profilesRef = useRef(profiles); profilesRef.current = profiles;
  const activeRef = useRef(activeId); activeRef.current = activeId;
  useEffect(() => {
    if (!actions.onSwitchQuiet || !actions.onCreatePath) return;
    const agency = (actions.authorText || '').replace(/[\s\u00A0]+/g, ' ').trim();
    const dept = (actions.deptText || '').replace(/[\s\u00A0]+/g, ' ').trim();
    if (!agency) { setChip(null); return; }
    const h = window.setTimeout(() => {
      const ae = document.activeElement as HTMLElement | null;
      if (ae && (ae.id === 'input-default-author' || ae.id === 'input-default-author-dept')) return; // vẫn đang gõ
      const ps = profilesRef.current;
      const a = normS(agency), d = normS(dept);
      const rootM = findAgencyNode(ps, agency);
      const childM = rootM && d ? ps.find((p) => profileSubtreeIds(ps, rootM.id).includes(p.id) && p.id !== rootM.id && normS(p.name) === d) : undefined;
      const targetId = rootM ? (d ? childM?.id : rootM.id) : undefined;
      if (targetId) { setChip(null); if (targetId !== activeRef.current) actions.onSwitchQuiet!(targetId, rootM!.id); return; }
      const key = `${a}|${d}`;
      if (dismissed === key) { setChip(null); return; }
      if (rootM && d && !childM) {
        // Cơ quan đã có bộ học: dùng bộ của cơ quan đó, chỉ phòng ban là mới
        if (!profileSubtreeIds(ps, rootM.id).includes(activeRef.current)) actions.onSwitchQuiet!(rootM.id, rootM.id);
        setChip({ agency, dept, label: `Tạo bộ con "${dept}" trong "${rootM.name}"` });
      } else {
        setChip({ agency, dept, label: dept ? `Tạo bộ "${agency}" › "${dept}"` : `Tạo bộ học "${agency}"` });
      }
    }, 600);
    return () => window.clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actions.authorText, actions.deptText, profiles, dismissed, blurTick]);

  const target = (level: Level) => (level === 'parent' ? cha : childSelected ? active : undefined);
  const start = (level: Level, kind: 'add' | 'rename' | 'delete') => {
    setEdit({ level, kind });
    setText(kind === 'rename' ? target(level)?.name ?? '' : '');
  };
  const done = () => { setEdit(null); setText(''); };
  const submit = (asRoot?: boolean) => {
    if (!edit) return;
    const t = target(edit.level);
    if (edit.kind === 'add') {
      const name = text.trim();
      if (!name) return;
      // Con: tạo dưới đơn vị đang chọn ở ô Cha. Cha: tạo đơn vị MỚI nằm trong đơn vị đang chọn (vd huyện trong tỉnh), hoặc ở cấp gốc.
      if (edit.level === 'child') actions.onCreate(name, cha?.id);
      else actions.onCreate(name, asRoot ? undefined : cha?.id, true);
    } else if (edit.kind === 'rename' && t) {
      const name = text.trim();
      if (!name) return;
      actions.onRename(t.id, name);
    } else if (edit.kind === 'delete' && t) {
      actions.onRemove(t.id);
    }
    done();
  };

  const label = (level: Level) => (level === 'parent' ? 'bộ cha' : 'bộ con');
  const t = edit ? target(edit.level) : undefined;

  const levelButtons = (level: Level) => {
    const has = !!target(level);
    const chaCount = cha ? profileSubtreeIds(profiles, cha.id).length : 0;
    const canDelete = has && (level === 'child' || profiles.length > chaCount);
    return (
      <span className="inline-flex items-center gap-1">
        <button className={ICON_BTN} onClick={() => start(level, 'add')} title={level === 'parent' ? `Thêm đơn vị mới (vd huyện) vào "${cha?.name ?? ''}", hoặc ở cấp gốc` : `Thêm bộ con (phòng ban) vào "${cha?.name ?? ''}"`}>
          <Plus className="w-3.5 h-3.5 text-emerald-300" />
        </button>
        <button className={ICON_BTN} disabled={!has} onClick={() => start(level, 'rename')} title={`Đổi tên ${label(level)} đang chọn`}>
          <Pencil className="w-3.5 h-3.5 text-sky-300" />
        </button>
        <button className={ICON_BTN} disabled={!canDelete} onClick={() => start(level, 'delete')} title={`Xoá ${label(level)} đang chọn (kèm dữ liệu học của nó)`}>
          <Trash2 className="w-3.5 h-3.5 text-rose-300" />
        </button>
      </span>
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-chrome-200">
      <span className="font-medium" title="Mỗi bộ học có danh sách Ký hiệu VB và dữ liệu học riêng. Xếp thành cây: Tỉnh › Huyện (= Tác giả) › Phòng ban.">Bộ học:</span>

      <label className="flex items-center gap-1.5" title="Cha = đơn vị (tỉnh, huyện…) — là Tác giả của hồ sơ. Chọn đơn vị nào thì ô Con hiện các bộ trực thuộc đơn vị đó.">
        <span className="text-chrome-300">Cha</span>
        <select
          value={cha?.id ?? ''}
          onChange={(e) => { done(); actions.onSwitch(e.target.value, e.target.value); }}
          className={SELECT_CLS}
        >
          {chaOptions.map((p) => (
            <option key={p.id} value={p.id} className="text-slate-900 bg-white">{'  '.repeat(p.depth)}{p.depth > 0 ? '└ ' : ''}{p.name}</option>
          ))}
        </select>
      </label>
      {levelButtons('parent')}

      <ChevronRight className="w-3.5 h-3.5 text-chrome-400" />

      <label className="flex items-center gap-1.5" title="Con = các bộ trực thuộc đơn vị đang chọn (huyện của tỉnh, phòng ban của huyện…). Bộ con là Phòng ban.">
        <span className="text-chrome-300">Con</span>
        <select
          value={conValue}
          onChange={(e) => {
            done();
            const picked = byId.get(e.target.value);
            // Chọn một đơn vị (vd Mỏ Cày Bắc trong Bến Tre) → đi vào đơn vị đó (nó trở thành Cha), không coi là phòng ban
            if (picked && picked.id !== cha?.id && isChaNode(profiles, picked)) actions.onSwitch(picked.id, picked.id);
            else actions.onSwitch(e.target.value, cha?.id);
          }}
          className={SELECT_CLS}
        >
          <option value={cha?.id ?? ''} className="text-slate-900 bg-white">{children.length ? '— không có phòng ban —' : '— chưa có bộ con —'}</option>
          {children.map((p) => (
            <option key={p.id} value={p.id} className="text-slate-900 bg-white">{isChaNode(profiles, p) ? '› ' : ''}{p.name}</option>
          ))}
        </select>
      </label>
      {levelButtons('child')}

      {active && moveOptions.length > 0 && (
        <label className="flex items-center gap-1" title={`Đổi chỗ của bộ đang chọn "${active.name}" trong cây: chọn bộ mà nó nằm bên trong (hoặc cấp gốc). Các bộ con của nó đi theo; dữ liệu đã học và ký hiệu giữ nguyên.`}>
          <span className="text-chrome-300">"{active.name.length > 24 ? active.name.slice(0, 24) + '…' : active.name}" nằm trong</span>
          <select
            value={active.parentId ?? ''}
            onChange={(e) => actions.onMove(active.id, e.target.value || undefined)}
            className={SELECT_CLS}
          >
            <option value="" className="text-slate-900 bg-white">— cấp gốc (không nằm trong bộ nào) —</option>
            {moveOptions.map((p) => (
              <option key={p.id} value={p.id} className="text-slate-900 bg-white">{'  '.repeat(p.depth)}{p.depth > 0 ? '└ ' : ''}{p.name}</option>
            ))}
          </select>
        </label>
      )}

      {actions.onToggleAuto && (
        <label
          className="inline-flex items-center gap-1 cursor-pointer select-none text-chrome-200"
          title="Bật: khi bấm Thêm dòng mà Tác giả / Phòng ban chưa có bộ học thì tự tạo, và ký hiệu dòng đó dùng mà bộ chưa có thì tự thêm vào bộ (có thông báo, dòng vừa nhập giữ nguyên). Tắt: chỉ hỏi."
        >
          <input type="checkbox" checked={!!actions.autoCreate} onChange={(e) => actions.onToggleAuto!(e.target.checked)} className="w-3.5 h-3.5 cursor-pointer accent-emerald-500" />
          <span>Tự tạo bộ &amp; thêm ký hiệu khi thêm dòng</span>
        </label>
      )}

      {chip && !edit && (
        <span className="inline-flex items-center gap-1.5 pl-2 border-l border-chrome-600" title="Chữ bạn gõ ở ô Tác giả / Phòng ban chưa có bộ học. Tạo để có ký hiệu và dữ liệu học riêng; bỏ qua thì chỉ dùng cho hồ sơ này.">
          <span className="text-amber-200">Chưa có bộ học cho chữ vừa gõ:</span>
          <button
            onClick={() => { actions.onCreatePath!(chip.agency, chip.dept); setChip(null); }}
            className="px-2 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
          >
            + {chip.label}
          </button>
          <button
            onClick={() => { setDismissed(`${normS(chip.agency)}|${normS(chip.dept)}`); setChip(null); }}
            className="px-2 py-1 rounded-md bg-chrome-800 hover:bg-chrome-700 text-chrome-100 border border-chrome-600 cursor-pointer"
          >
            Chỉ dùng lần này
          </button>
        </span>
      )}

      {edit && (
        <span className="inline-flex items-center gap-1.5 pl-2 border-l border-chrome-600">
          {edit.kind === 'delete' ? (
            <>
              <span className="text-rose-300 font-semibold">
                Xoá {label(edit.level)} "{t?.name}"{profiles.some((x) => x.parentId === t?.id) ? ' cùng các bộ con và' : ' và'} toàn bộ dữ liệu của nó?
              </span>
              <button onClick={() => submit()} className="px-2 py-1 rounded-md bg-red-600 hover:bg-red-700 text-white font-bold cursor-pointer">Xoá</button>
            </>
          ) : (
            <>
              <input
                autoFocus
                onFocus={(e) => e.currentTarget.select()}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') submit(); else if (e.key === 'Escape') done(); }}
                placeholder={edit.kind === 'add' ? (edit.level === 'parent' ? `Tên đơn vị trong "${cha?.name ?? ''}" (vd Mỏ Cày Bắc)` : `Tên bộ con của "${cha?.name ?? ''}"`) : 'Tên mới'}
                className={INPUT_CLS}
              />
              <button onClick={() => submit()} className="p-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer" title={edit.kind === 'add' && edit.level === 'parent' ? `Lưu — nằm trong "${cha?.name ?? ''}" (Enter)` : 'Lưu (Enter)'}><Check className="w-3.5 h-3.5" /></button>
              {edit.kind === 'add' && edit.level === 'parent' && cha && (
                <button onClick={() => submit(true)} className="px-2 py-1 rounded-md bg-chrome-800 hover:bg-chrome-700 text-chrome-100 border border-chrome-600 cursor-pointer" title="Tạo ở cấp gốc, không nằm trong đơn vị nào (vd một tỉnh khác)">Cấp gốc</button>
              )}
            </>
          )}
          <button onClick={done} className="p-1.5 rounded-md bg-chrome-800 hover:bg-chrome-700 text-chrome-100 border border-chrome-600 cursor-pointer" title="Huỷ (Esc)"><X className="w-3.5 h-3.5" /></button>
        </span>
      )}
    </div>
  );
};

/**
 * BẢN MINI: chỉ MỘT danh sách "Bộ học" (không chia Cha / Con, không cây, không tự tạo).
 * Chọn bộ học = chọn Tác giả (cơ quan) và danh mục ký hiệu + dữ liệu học riêng của cơ quan đó.
 * Bộ học nằm trong bộ khác (nếu có sẵn từ bản đầy đủ) hiện dạng "Cha › Con".
 */
const ProfileBarMini: React.FC<{ actions: ProfileBarActions }> = ({ actions }) => {
  const { profiles, activeId } = actions;
  const [edit, setEdit] = useState<'add' | 'rename' | 'delete' | null>(null);
  const [text, setText] = useState('');
  const byId = new Map(profiles.map((p) => [p.id, p]));
  const labelOf = (p: LearnerProfile) => {
    const parts: string[] = [];
    let cur: LearnerProfile | undefined = p;
    for (let i = 0; cur && i < 10; i++) { parts.unshift(cur.name); cur = cur.parentId ? byId.get(cur.parentId) : undefined; }
    return parts.join(' › ');
  };
  const collator = new Intl.Collator('vi', { sensitivity: 'base', numeric: true });
  const list = profiles.map((p) => ({ id: p.id, label: labelOf(p) })).sort((a, b) => collator.compare(a.label, b.label));
  const active = byId.get(activeId);
  const hasKids = !!active && profiles.some((q) => q.parentId === active.id);
  const done = () => { setEdit(null); setText(''); };
  const submit = () => {
    const name = text.trim();
    if (edit === 'add' && name) actions.onCreate(name, undefined);
    else if (edit === 'rename' && name && active) actions.onRename(active.id, name);
    else if (edit === 'delete' && active) actions.onRemove(active.id);
    done();
  };
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-chrome-200">
      <span className="font-medium" title="Mỗi bộ học (thường là một cơ quan) có danh sách Ký hiệu VB và dữ liệu học riêng. Chọn bộ học thì ô Tác giả tự điền theo tên bộ học.">Bộ học:</span>
      <select
        value={activeId}
        onChange={(e) => { done(); actions.onSwitch(e.target.value); }}
        className={SELECT_CLS}
      >
        {list.map((p) => (<option key={p.id} value={p.id} className="text-slate-900 bg-white">{p.label}</option>))}
      </select>
      <span className="inline-flex items-center gap-1">
        <button className={ICON_BTN} onClick={() => { setEdit('add'); setText(''); }} title="Thêm bộ học mới (cơ quan mới)">
          <Plus className="w-3.5 h-3.5 text-emerald-300" />
        </button>
        <button className={ICON_BTN} disabled={!active} onClick={() => { setEdit('rename'); setText(active?.name ?? ''); }} title="Đổi tên bộ học đang chọn">
          <Pencil className="w-3.5 h-3.5 text-sky-300" />
        </button>
        <button className={ICON_BTN} disabled={!active || profiles.length < 2} onClick={() => setEdit('delete')} title="Xoá bộ học đang chọn (kèm dữ liệu học của nó)">
          <Trash2 className="w-3.5 h-3.5 text-rose-300" />
        </button>
      </span>
      {edit && (
        <span className="inline-flex items-center gap-1.5 pl-2 border-l border-chrome-600">
          {edit === 'delete' ? (
            <>
              <span className="text-rose-300 font-semibold">Xoá bộ học "{active?.name}"{hasKids ? ' cùng các bộ nằm trong nó và' : ' và'} toàn bộ dữ liệu của nó?</span>
              <button onClick={submit} className="px-2 py-1 rounded-md bg-red-600 hover:bg-red-700 text-white font-bold cursor-pointer">Xoá</button>
            </>
          ) : (
            <>
              <input
                autoFocus
                onFocus={(e) => e.currentTarget.select()}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') submit(); else if (e.key === 'Escape') done(); }}
                placeholder={edit === 'add' ? 'Tên cơ quan (vd UBND Huyện Mỏ Cày Bắc)' : 'Tên mới'}
                className={INPUT_CLS}
              />
              <button onClick={submit} className="p-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer" title="Lưu (Enter)"><Check className="w-3.5 h-3.5" /></button>
            </>
          )}
          <button onClick={done} className="p-1.5 rounded-md bg-chrome-800 hover:bg-chrome-700 text-chrome-100 border border-chrome-600 cursor-pointer" title="Huỷ (Esc)"><X className="w-3.5 h-3.5" /></button>
        </span>
      )}
    </div>
  );
};

export const ProfileBar: React.FC<{ actions: ProfileBarActions }> = ({ actions }) =>
  MINI ? <ProfileBarMini actions={actions} /> : <ProfileBarFull actions={actions} />;
