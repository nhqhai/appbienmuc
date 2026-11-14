import React, { useRef, useState } from 'react';
import { X, Brain, Upload, Download, Trash2, CheckCircle2, AlertTriangle, Plus } from 'lucide-react';
import { SuffixItem } from '../types';
import { EvaluationResult, codeKey } from '../utils/suffixLearner';
import { collectSamplesFromExcel, FileLearnReport } from '../utils/learnFromExcel';
import { parseLearnedData, serializeLearnedData } from '../utils/suffixLearnerStorage';
import {
  LEARNER_BTN_CLS as btnCls,
  LearnerModalBaseProps,
  LearnerProfileSection,
  LearnerResetButton,
  LearnerTemplateSection,
  ToastFn,
} from './SuffixLearnerShared';

export interface SuffixLearnerModalProps extends LearnerModalBaseProps {
  /** Thêm ký hiệu còn thiếu vào danh mục (chỉ THÊM, không xoá/sửa gì có sẵn). */
  onAddSuffixes: (items: SuffixItem[]) => void;
}

const yearsText = (years: number[]): string =>
  years.length === 0 ? 'chưa rõ năm' : years.length === 1 ? String(years[0]) : `${years[0]}–${years[years.length - 1]}`;

export const SuffixLearnerModal: React.FC<SuffixLearnerModalProps> = ({
  isOpen,
  onClose,
  learner,
  profileActions,
  onChanged,
  config,
  defaultTemplate,
  onAddSuffixes,
  onShowToast,
}) => {
  const [template, setTemplate] = useState(defaultTemplate || config.templates[0] || '');
  const [busy, setBusy] = useState(false);
  const [reports, setReports] = useState<FileLearnReport[]>([]);
  const [missingCodes, setMissingCodes] = useState<string[]>([]);
  const [unknownInfo, setUnknownInfo] = useState<{ list: Array<{ label: string; rows: number }>; noVv: number }>({ list: [], noVv: 0 });
  const [evaluation, setEvaluation] = useState<EvaluationResult | null>(null);
  const excelInputRef = useRef<HTMLInputElement>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);
  // learner là đối tượng có thể thay đổi bên trong; `onChanged` làm cha render lại → tính lại các giá trị dưới đây.
  const sampleCount = learner.sampleCount(template);
  const stats = learner.codeStats(template);

  if (!isOpen) return null;

  const knownKeys = new Set(config.suffixItems.filter((s) => s.templateRef === template).map((s) => codeKey(s.code)));
  const toast = (type: Parameters<ToastFn>[0], message: string, title?: string) => onShowToast?.(type, message, title, 5000);

  const changed = () => {
    setEvaluation(null);
    onChanged();
  };

  /** Bật học cho Loại VB đang chọn; lần đầu bật thì nạp luôn từ khoá gắn tay cũ (nếu có). */
  const enableTemplate = () => {
    learner.setEnabled(template, true);
    learner.mergeLegacyKeywords(template, config.suffixItems);
  };

  const handleLearnFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0 || !template) return;
    setBusy(true);
    try {
      const result = await collectSamplesFromExcel(files, template, config);
      const added = learner.learn(template, result.samples);
      enableTemplate();
      // Dòng của Loại VB khác lẫn trong file: chỉ nạp sang loại đó nếu loại đó đang bật học, không thì bỏ qua.
      let routed = 0;
      for (const [other, list] of Object.entries(result.others)) {
        if (learner.isEnabled(other)) routed += learner.learn(other, list);
      }
      setReports(result.reports);
      setMissingCodes(result.missingCodes);
      setUnknownInfo({ list: result.unknownTemplates, noVv: result.noVvRows });
      changed();
      toast(
        added > 0 ? 'success' : 'info',
        `Đọc ${result.samples.length} văn bản, học thêm ${added} mẫu mới (${result.samples.length - added} mẫu đã có/trùng).`,
        'Học từ Excel'
      );
      if (routed > 0) toast('info', `Đã nạp thêm ${routed} mẫu sang các Loại VB khác lẫn trong file (loại đang bật học).`, 'Học từ Excel');
    } finally {
      setBusy(false);
    }
  };

  const handleAddMissing = () => {
    const additions: SuffixItem[] = missingCodes.map((raw) => ({ code: `/${raw}`, templateRef: template }));
    onAddSuffixes([...config.suffixItems, ...additions]);
    setMissingCodes([]);
    toast('success', `Đã thêm ${additions.length} ký hiệu vào danh mục "${template}".`, 'Đã thêm ký hiệu');
  };

  const [exportAll, setExportAll] = useState(false);

  const handleExport = () => {
    const full = learner.getData();
    const data = exportAll
      ? full
      : {
          ...full,
          enabledTemplates: full.enabledTemplates.filter((t) => t === template),
          templates: full.templates[template] ? { [template]: full.templates[template] } : {},
          legacyMerged: (full.legacyMerged ?? []).filter((t) => t === template),
        };
    const blob = new Blob([serializeLearnedData(data)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hoc-ky-hieu-${exportAll ? 'tat-ca' : template.replace(/[^\p{L}\p{N}]+/gu, '-')}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = parseLearnedData(JSON.parse(await file.text()));
      if (!parsed) throw new Error('File không phải dữ liệu học ký hiệu hợp lệ.');
      let added = 0;
      for (const [name, data] of Object.entries(parsed.templates)) {
        added += learner.learn(name, data.samples);
      }
      parsed.enabledTemplates.forEach((t) => learner.setEnabled(t, true));
      changed();
      toast('success', `Đã nhập file sao lưu, thêm ${added} mẫu mới.`, 'Nhập dữ liệu học');
    } catch (err) {
      toast('error', err instanceof Error ? err.message : String(err), 'Không nhập được');
    }
  };

  const handleReset = () => {
    learner.reset(template);
    setReports([]);
    setMissingCodes([]);
    changed();
  };

  const accuracy = evaluation && evaluation.total > 0 ? Math.round((evaluation.top1Correct / evaluation.total) * 100) : null;
  const top3Accuracy = evaluation && evaluation.total > 0 ? Math.round((evaluation.top3Correct / evaluation.total) * 100) : null;
  const autoAccuracy = evaluation && evaluation.autoApplied > 0 ? Math.round((evaluation.autoCorrect / evaluation.autoApplied) * 100) : null;

  return (
    <div className="fixed inset-0 z-[60] bg-chrome-900/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden border-2 border-indigo-300/60">
        <div className="p-4 bg-indigo-700 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Brain className="w-6 h-6 text-amber-200" />
            <div>
              <h3 className="font-bold text-base">Học Ký Hiệu Từ Trích Yếu</h3>
              <p className="text-xs text-indigo-100/90">Học ký hiệu từ file Excel và từ văn bản đã nhập</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/15">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-5 text-sm text-slate-800">
          <LearnerProfileSection
            profileActions={profileActions}
            primaryCls="bg-indigo-600 text-white hover:bg-indigo-700"
            onProfileChanged={() => {
              setReports([]);
              setMissingCodes([]);
              setEvaluation(null);
            }}
          />

          <LearnerTemplateSection
            templates={config.templates}
            template={template}
            onTemplateChange={(t) => {
              setTemplate(t);
              setReports([]);
              setMissingCodes([]);
              setEvaluation(null);
            }}
            sampleCount={sampleCount}
            codeCount={stats.length}
          />

          {/* Học từ Excel */}
          <section className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <button onClick={() => excelInputRef.current?.click()} disabled={busy || !template} className={`${btnCls} bg-indigo-600 text-white hover:bg-indigo-700`}>
                <Upload className="w-3.5 h-3.5" /> {busy ? 'Đang đọc...' : 'Chọn nhiều file Excel để học'}
              </button>
              
            </div>
            <input ref={excelInputRef} type="file" multiple accept=".xlsx" className="hidden" onChange={handleLearnFiles} />
            {reports.length > 0 && (
              <ul className="text-xs space-y-0.5 max-h-32 overflow-y-auto">
                {reports.map((r) => (
                  <li key={r.fileName} className={r.error ? 'text-red-600' : 'text-slate-700'}>
                    {r.error ? <AlertTriangle className="inline w-3 h-3 mr-1" /> : <CheckCircle2 className="inline w-3 h-3 mr-1 text-green-600" />}
                    {r.fileName}: {r.error ? `lỗi — ${r.error}` : `${r.samples}/${r.rows} dòng thuộc "${template}"${r.otherRows ? ` · ${r.otherRows} dòng loại khác` : ''}${r.noTemplate ? ` · ${r.noTemplate} dòng không rõ Loại VB nên bỏ qua` : ''}`}
                  </li>
                ))}
              </ul>
            )}
            {(unknownInfo.list.length > 0 || unknownInfo.noVv > 0) && (
              <div className="text-xs rounded-lg border border-slate-300 bg-slate-50 p-2 flex flex-wrap items-center gap-2">
                <AlertTriangle className="w-3.5 h-3.5 text-slate-500" />
                <span>
                  Bỏ qua dòng có Loại VB chưa có trong danh sách:{' '}
                  {unknownInfo.list.map((u) => `${u.label} (${u.rows} dòng)`).join('; ')}
                  {unknownInfo.noVv > 0 ? `${unknownInfo.list.length > 0 ? '; ' : ''}${unknownInfo.noVv} dòng không có "v/v"` : ''}.
                </span>
              </div>
            )}
            {missingCodes.length > 0 && (
              <div className="text-xs rounded-lg border border-amber-300 bg-amber-50 p-2 flex flex-wrap items-center gap-2">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                <span>
                  {missingCodes.length} ký hiệu trong Excel chưa có trong danh mục: <b>{missingCodes.join(', ')}</b>.
                </span>
                <button onClick={handleAddMissing} className={`${btnCls} bg-amber-500 text-white hover:bg-amber-600`}>
                  <Plus className="w-3.5 h-3.5" /> Thêm vào danh mục
                </button>
              </div>
            )}
          </section>

          {/* Độ chính xác */}
          <section className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <button onClick={() => setEvaluation(learner.evaluate(template))} disabled={sampleCount === 0} className={`${btnCls} bg-indigo-600 text-white hover:bg-indigo-700`}>
                Kiểm tra độ chính xác
              </button>
              
            </div>
            {evaluation && (
              <div className="text-xs bg-indigo-50 border border-indigo-200 rounded-lg p-2 space-y-1">
                <p>
                  Trên {evaluation.total} văn bản: đoán đúng ký hiệu đầu tiên <b>{accuracy ?? 0}%</b>; ký hiệu thật nằm trong 3 gợi ý đầu <b>{top3Accuracy ?? 0}%</b>.
                </p>
                {Number.isFinite(evaluation.autoThreshold) ? (
                  <p>
                    App tự điền {evaluation.autoApplied} văn bản ({Math.round((evaluation.autoApplied / Math.max(1, evaluation.total)) * 100)}%)
                    {autoAccuracy !== null && <> — trong đó đúng <b>{autoAccuracy}%</b></>}.
                  </p>
                ) : (
                  <p>Dữ liệu hiện chưa đủ chắc để tự điền an toàn nên app chỉ hiện nút gợi ý. Học thêm file để cải thiện.</p>
                )}
              </div>
            )}
          </section>

          {/* Thống kê ký hiệu */}
          {stats.length > 0 && (
            <section>
              <h4 className="font-bold text-xs uppercase text-slate-500 mb-1">Ký hiệu đã học</h4>
              <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-lg">
                <table className="w-full text-xs">
                  <tbody>
                    {stats.map((s) => (
                      <tr key={s.key} className="border-b border-slate-100 last:border-0">
                        <td className="px-2 py-1 font-mono">{s.key.toUpperCase()}</td>
                        <td className="px-2 py-1 text-right">{s.count} văn bản</td>
                        <td className="px-2 py-1 text-slate-500">{yearsText(s.years)}</td>
                        <td className="px-2 py-1 text-amber-600">{knownKeys.has(s.key) ? '' : 'chưa có trong danh mục'}</td>
                        <td className="px-2 py-1 text-right">
                          <button
                            onClick={() => { learner.removeCode(template, s.key); changed(); toast('success', `Đã xoá ký hiệu ${s.key.toUpperCase()} khỏi dữ liệu học của "${template}".`, 'Xoá ký hiệu'); }}
                            className="text-red-500 hover:text-red-700"
                            title="Xoá ký hiệu này khỏi dữ liệu học"
                          ><Trash2 className="w-3.5 h-3.5" /></button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Sao lưu / xoá */}
          <section className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200">
            <label className="inline-flex items-center gap-1 text-xs text-slate-600 cursor-pointer select-none">
              <input type="checkbox" checked={exportAll} onChange={(e) => setExportAll(e.target.checked)} /> Xuất tất cả loại
            </label>
            <button onClick={handleExport} disabled={exportAll ? learner.getData().templates && Object.keys(learner.getData().templates).length === 0 : sampleCount === 0} className={`${btnCls} bg-slate-100 text-slate-700 hover:bg-slate-200`}><Download className="w-3.5 h-3.5" /> Xuất sao lưu</button>
            <button onClick={() => backupInputRef.current?.click()} className={`${btnCls} bg-slate-100 text-slate-700 hover:bg-slate-200`}><Upload className="w-3.5 h-3.5" /> Nhập sao lưu</button>
            <input ref={backupInputRef} type="file" accept=".json" className="hidden" onChange={handleImportBackup} />
            <div className="ml-auto flex items-center gap-2">
              <LearnerResetButton template={template} disabled={sampleCount === 0} onReset={handleReset} />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
