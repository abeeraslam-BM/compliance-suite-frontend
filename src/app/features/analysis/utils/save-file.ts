import { ExportFile } from '../models/analysis.model';

/** Hands a downloaded file to the browser under the name UC-15 gave it. */
export function saveFile(file: ExportFile): void {
    const url = URL.createObjectURL(file.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
