// Windows editor discovery and launching. Main process only; never use a shell.
const fs = require('fs');
const path = require('path').win32;
const { spawn } = require('child_process');

function isExecutable(candidate, filesystem = fs) {
  if (typeof candidate !== 'string' || !path.isAbsolute(candidate) ||
      path.extname(candidate).toLowerCase() !== '.exe') return false;
  try {
    return filesystem.existsSync(candidate) && filesystem.statSync(candidate).isFile();
  } catch { return false; }
}

function describeEditor(executable) {
  const names = {
    'code.exe': ['VS Code', 'code'],
    'cursor.exe': ['Cursor', 'code'],
    'code - insiders.exe': ['VS Code Insiders', 'code'],
    'vscodium.exe': ['VSCodium', 'code'],
    'sublime_text.exe': ['Sublime Text', 'sublime'],
    'notepad++.exe': ['Notepad++', 'notepad++'],
    'notepad.exe': ['Notepad', 'other']
  };
  const [name, kind] = names[path.basename(executable).toLowerCase()] ||
    [path.basename(executable, path.extname(executable)), 'other'];
  return { executable, name, kind };
}

function detectEditor(env = process.env, filesystem = fs) {
  const local = env.LOCALAPPDATA;
  const program = env.ProgramFiles;
  const program86 = env['ProgramFiles(x86)'];
  const candidates = [];
  const add = (root, relative) => { if (root) candidates.push(path.resolve(root, relative)); };
  add(local, 'Programs/Microsoft VS Code/Code.exe');
  add(program, 'Microsoft VS Code/Code.exe');
  add(local, 'Programs/cursor/Cursor.exe');
  for (const root of [local && path.join(local, 'Programs'), program, program86]) {
    add(root, 'Microsoft VS Code Insiders/Code - Insiders.exe');
  }
  for (const root of [local && path.join(local, 'Programs'), program, program86]) {
    add(root, 'VSCodium/VSCodium.exe');
  }
  for (const root of [program, program86]) {
    add(root, 'Sublime Text/sublime_text.exe');
    add(root, 'Sublime Text 3/sublime_text.exe');
  }
  for (const root of [program, program86]) add(root, 'Notepad++/notepad++.exe');
  const windows = env.SystemRoot || env.WINDIR || 'C:\\Windows';
  add(windows, 'System32/notepad.exe');
  add(windows, 'notepad.exe');
  const executable = candidates.find((candidate) => isExecutable(candidate, filesystem));
  return executable ? describeEditor(executable) : null;
}

function editorArguments(editor, file, requestedLine) {
  const line = Number.isSafeInteger(requestedLine) && requestedLine > 0 ? requestedLine : 1;
  if (editor.kind === 'code') return ['--goto', `${file}:${line}`];
  if (editor.kind === 'sublime') return [`${file}:${line}`];
  if (editor.kind === 'notepad++') return [`-n${line}`, file];
  return [file];
}

function launchEditor(editor, file, line, spawnProcess = spawn) {
  return new Promise((resolve) => {
    try {
      const child = spawnProcess(editor.executable, editorArguments(editor, file, line), {
        shell: false, detached: true, stdio: 'ignore'
      });
      child.once('error', () => resolve(false));
      child.once('spawn', () => { child.unref(); resolve(true); });
    } catch { resolve(false); }
  });
}

module.exports = { isExecutable, describeEditor, detectEditor, editorArguments, launchEditor };
