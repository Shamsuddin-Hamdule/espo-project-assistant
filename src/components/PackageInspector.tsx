import React, { useMemo, useState } from 'react';
import { Check, Copy, FileCode2, FileJson, FileText, Search } from 'lucide-react';
import { GeneratedExtensionFile } from '../types/espo';

interface PackageInspectorProps {
  files: GeneratedExtensionFile[];
}

export const PackageInspector: React.FC<PackageInspectorProps> = ({ files }) => {
  const [selectedPath, setSelectedPath] = useState<string>(files[0]?.path ?? '');
  const [query, setQuery] = useState('');
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  const filteredFiles = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return files;
    return files.filter(
      (f) => f.path.toLowerCase().includes(q) || f.summary.toLowerCase().includes(q)
    );
  }, [files, query]);

  const activeFile = useMemo(
    () =>
      files.find((f) => f.path === selectedPath) ??
      filteredFiles[0] ??
      files[0] ??
      null,
    [files, filteredFiles, selectedPath]
  );

  const handleCopy = async () => {
    if (!activeFile) return;
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopiedPath(activeFile.path);
      setTimeout(() => setCopiedPath(null), 1800);
    } catch {
      // Fallback ignored if clipboard permissions are blocked
    }
  };

  const renderIcon = (lang: GeneratedExtensionFile['language']) => {
    if (lang === 'php') return <FileCode2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />;
    if (lang === 'javascript') return <FileCode2 className="w-3.5 h-3.5 text-sky-600 shrink-0" />;
    if (lang === 'json') return <FileJson className="w-3.5 h-3.5 text-amber-600 shrink-0" />;
    return <FileText className="w-3.5 h-3.5 text-slate-500 shrink-0" />;
  };

  const lines = activeFile ? activeFile.content.split('\n') : [];

  return (
    <div className="max-w-[1440px] mx-auto px-6 py-6 grid grid-cols-1 lg:grid-cols-[340px_minmax(0,1fr)] gap-6 items-start">
      {/* File List */}
      <aside className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-3.5 border-b border-slate-200 space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold text-slate-700">
              Package Archive Tree
            </h2>
            <span className="text-xs text-slate-500 tabular-nums">
              {files.length} files
            </span>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter files..."
              aria-label="Filter extension files"
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
          </div>
        </div>

        <ul className="max-h-[640px] overflow-y-auto divide-y divide-slate-100">
          {filteredFiles.map((file) => {
            const isSelected = activeFile?.path === file.path;
            return (
              <li key={file.path}>
                <button
                  type="button"
                  onClick={() => setSelectedPath(file.path)}
                  className={`w-full text-left px-3.5 py-2.5 flex items-start gap-2 transition-colors cursor-pointer ${
                    isSelected ? 'bg-blue-50 text-blue-900' : 'hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <span className="mt-0.5">{renderIcon(file.language)}</span>
                  <span className="min-w-0 font-mono text-[11px] leading-relaxed break-all">
                    {file.path}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </aside>

      {/* Code Viewer */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden min-w-0">
        {activeFile ? (
          <>
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-mono text-xs font-semibold text-slate-900 break-all">
                  {activeFile.path}
                </p>
                <p className="text-xs text-slate-500 mt-1">{activeFile.summary}</p>
              </div>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                {copiedPath === activeFile.path ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy File
                  </>
                )}
              </button>
            </div>

            <div className="bg-slate-950 text-slate-100 overflow-x-auto max-h-[640px] overflow-y-auto">
              <table className="w-full text-xs font-mono leading-relaxed border-collapse">
                <tbody>
                  {lines.map((line, index) => (
                    <tr key={index} className="hover:bg-slate-900/80">
                      <td className="select-none text-right pr-4 pl-4 py-0.5 text-slate-500 tabular-nums w-12 align-top">
                        {index + 1}
                      </td>
                      <td className="pr-5 py-0.5 whitespace-pre text-slate-100">
                        {line || ' '}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className="p-10 text-center text-sm text-slate-500">
            No files match your filter.
          </div>
        )}
      </section>
    </div>
  );
};
