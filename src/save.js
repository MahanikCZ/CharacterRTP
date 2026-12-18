// Uložení souboru: v aplikaci (Tauri) přes systémový dialog „Uložit jako“,
// v obyčejném prohlížeči jako stažený soubor.

const inTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export async function saveFile(bytes, fileName, filterName, ext) {
  if (inTauri) {
    const { save } = await import('@tauri-apps/plugin-dialog');
    const { invoke } = await import('@tauri-apps/api/core');
    const path = await save({ defaultPath: fileName, filters: [{ name: filterName, extensions: [ext] }] });
    if (!path) return null; // uživatel dialog zrušil
    await invoke('save_file', { path, data: Array.from(bytes) });
    return path;
  }
  const url = URL.createObjectURL(new Blob([bytes]));
  const a = Object.assign(document.createElement('a'), { href: url, download: fileName });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return fileName;
}

/** Uloží další soubor vedle už uloženého (např. shader vedle postavy). */
export async function saveBeside(mainPath, fileName, bytes) {
  if (inTauri) {
    const { invoke } = await import('@tauri-apps/api/core');
    const dir = mainPath.replace(/[\\/][^\\/]*$/, '');
    const sep = mainPath.includes('\\') ? '\\' : '/';
    await invoke('save_file', { path: `${dir}${sep}${fileName}`, data: Array.from(bytes) });
    return;
  }
  await saveFile(bytes, fileName, '', '');
}
