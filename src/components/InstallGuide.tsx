import React from 'react';
import { Download, Wand2 } from 'lucide-react';
import { ExtensionConfig } from '../types/espo';

interface InstallGuideProps {
  config: ExtensionConfig;
  onDownloadZip: () => void;
  onOpenWizard?: () => void;
}

export const InstallGuide: React.FC<InstallGuideProps> = ({
  config,
  onDownloadZip,
  onOpenWizard,
}) => {
  const projectEntity = config.projectEntityName || 'Project';
  const taskEntity = config.taskEntityName || 'ProjectTask';

  return (
    <div className="max-w-[1040px] mx-auto px-6 py-8 space-y-8">
      <div className="bg-white border border-slate-200 rounded-lg p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">
            Installing the EspoCRM Extension
          </h1>
          <p className="text-sm text-slate-600 mt-1 max-w-2xl">
            Deploy <span className="font-medium text-slate-900">{config.extensionName}</span> into any EspoCRM{' '}
            <span className="font-mono">{config.minEspoVersion}</span> instance using the built-in Extension Manager.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenWizard && (
            <button
              type="button"
              onClick={onOpenWizard}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Wand2 className="w-4 h-4 text-blue-600" />
              Open Setup Wizard
            </button>
          )}
          <button
            type="button"
            onClick={onDownloadZip}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            Download Extension .zip
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
        <section className="p-6 space-y-2">
          <h2 className="text-base font-semibold text-slate-900">
            01. Upload and Install the Package
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Sign in to your EspoCRM instance with an Administrator account and open{' '}
            <strong className="font-semibold text-slate-900">Administration → Extensions</strong>.
            Click <strong className="font-semibold text-slate-900">Upload</strong>, select the downloaded{' '}
            <span className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">
              espocrm-{(config.moduleName || 'ProjectManagement').toLowerCase()}-v{config.version}.zip
            </span>{' '}
            archive, and confirm <strong className="font-semibold text-slate-900">Install</strong>.
          </p>
        </section>

        <section className="p-6 space-y-2">
          <h2 className="text-base font-semibold text-slate-900">
            02. Rebuild Database Schema &amp; Cache
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            The <span className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">AfterInstall.php</span> script
            triggers an automatic metadata rebuild and registers{' '}
            <strong className="font-semibold text-slate-900">{config.projectLabelPlural}</strong> and{' '}
            <strong className="font-semibold text-slate-900">{config.taskLabelPlural}</strong> in the top navigation bar.
            If you are reinstalling an updated package, uninstall the old package first, upload the new archive, and run{' '}
            <strong className="font-semibold text-slate-900">Administration → Clear Cache</strong> followed by{' '}
            <strong className="font-semibold text-slate-900">Administration → Rebuild</strong>, then hard-refresh your browser.
          </p>
        </section>

        <section className="p-6 space-y-3">
          <h2 className="text-base font-semibold text-slate-900">
            03. Grant Team Member Access via Roles
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            In <strong className="font-semibold text-slate-900">Administration → Roles</strong>, update your team roles
            so members can view projects and manage their assigned tasks:
          </p>
          <div className="overflow-x-auto border border-slate-200 rounded-md">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2.5 px-4 font-semibold">Entity</th>
                  <th className="py-2.5 px-4 font-semibold">Create</th>
                  <th className="py-2.5 px-4 font-semibold">Read</th>
                  <th className="py-2.5 px-4 font-semibold">Edit</th>
                  <th className="py-2.5 px-4 font-semibold">Delete</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                <tr>
                  <td className="py-2.5 px-4 font-mono font-medium">
                    {projectEntity} ({config.projectLabelPlural})
                  </td>
                  <td className="py-2.5 px-4">Team / All</td>
                  <td className="py-2.5 px-4">Own / Team</td>
                  <td className="py-2.5 px-4">Own / Team</td>
                  <td className="py-2.5 px-4">No / Own</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 font-mono font-medium">
                    {taskEntity} ({config.taskLabelPlural})
                  </td>
                  <td className="py-2.5 px-4">Yes</td>
                  <td className="py-2.5 px-4">Team / All</td>
                  <td className="py-2.5 px-4">Own / Team</td>
                  <td className="py-2.5 px-4">Own</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 font-mono font-medium">
                    Document (Documents)
                  </td>
                  <td className="py-2.5 px-4">Yes</td>
                  <td className="py-2.5 px-4">Team / All</td>
                  <td className="py-2.5 px-4">Own / Team</td>
                  <td className="py-2.5 px-4">Own</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-500">
            Note: Any user assigned a {config.taskLabelSingular} is automatically added to the parent{' '}
            {config.projectLabelSingular}&apos;s <strong className="font-medium text-slate-700">Collaborators</strong>{' '}
            field, granting Read and Stream access to the {config.projectLabelSingular} even if they are not on its primary Team (as long as their Role does not set {projectEntity} Read to <span className="font-mono">No</span>).
          </p>
        </section>

        <section className="p-6 space-y-2">
          <h2 className="text-base font-semibold text-slate-900">
            04. Daily Workflow: Collaborators, Task Tracking &amp; Docs
          </h2>
          <ol className="list-decimal list-inside space-y-1.5 text-sm text-slate-600 leading-relaxed">
            <li>
              Open <strong className="font-semibold text-slate-900">{config.projectLabelPlural}</strong>, create a{' '}
              {config.projectLabelSingular}, and upload specs or contracts in the{' '}
              <strong className="font-semibold text-slate-900">Documents</strong> or{' '}
              <strong className="font-semibold text-slate-900">Project Files</strong> section.
            </li>
            <li>
              Inside the {config.projectLabelSingular}, scroll to the{' '}
              <strong className="font-semibold text-slate-900">{config.taskLabelPlural}</strong> sub-panel and use
              the inline <strong className="font-semibold text-slate-900">Add &amp; assign task</strong> bar (or{' '}
              <strong className="font-semibold text-slate-900">+</strong>) to create and assign tasks directly from
              the {config.projectLabelSingular} without navigating to {config.taskLabelPlural}.
            </li>
            <li>
              Assign any team member to a task: they are automatically added as a{' '}
              <strong className="font-semibold text-slate-900">Collaborator</strong> on the {config.projectLabelSingular},
              and a concise update is posted to the {config.projectLabelSingular} Stream.
            </li>
            <li>
              Open any <strong className="font-semibold text-slate-900">{config.taskLabelSingular}</strong> and scroll down
              to read or post in the <strong className="font-semibold text-slate-900">Project Stream</strong> and access
              shared <strong className="font-semibold text-slate-900">Project Documents</strong> without leaving the task.
            </li>
            {(config.enableCrmAssistant ?? true) && (
              <li>
                Click the <strong className="font-semibold text-slate-900">Assistant</strong> icon in EspoCRM&apos;s top-right navigation bar (after Clear Cache &amp; hard refresh) to ask questions, check overdue tasks, create or assign tasks, post stream updates, or issue voice commands from any CRM page.
              </li>
            )}
          </ol>
        </section>
      </div>
    </div>
  );
};
