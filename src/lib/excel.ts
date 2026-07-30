export type WorkbookRow = Record<string, unknown>;

type ExportWorkbookOptions = {
  filename: string;
  sheetName: string;
  rows: WorkbookRow[];
  columnWidths?: number[];
  columnFormats?: Record<string, string>;
};

export const parseWorkbookCell = (value: unknown) => String(value ?? '').trim();

export const readWorkbookRows = async (file: File): Promise<WorkbookRow[]> => {
  const XLSX = await import('xlsx');
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];

  if (!firstSheetName) {
    return [];
  }

  const worksheet = workbook.Sheets[firstSheetName];
  return XLSX.utils.sheet_to_json<WorkbookRow>(worksheet, {
    defval: '',
    raw: false,
  });
};

export const exportWorkbook = async ({
  filename,
  sheetName,
  rows,
  columnWidths,
  columnFormats,
}: ExportWorkbookOptions) => {
  const XLSX = await import('xlsx');
  const worksheet = XLSX.utils.json_to_sheet(rows);

  if (columnWidths?.length) {
    worksheet['!cols'] = columnWidths.map((width) => ({ wch: width }));
  }

  if (columnFormats && rows.length > 0) {
    const headers = Object.keys(rows[0]);
    const range = XLSX.utils.decode_range(worksheet['!ref'] ?? 'A1');

    headers.forEach((header, columnIndex) => {
      const format = columnFormats[header];
      if (!format) return;

      for (let rowIndex = range.s.r + 1; rowIndex <= range.e.r; rowIndex += 1) {
        const cellAddress = XLSX.utils.encode_cell({ c: columnIndex, r: rowIndex });
        if (worksheet[cellAddress]) {
          worksheet[cellAddress].z = format;
        }
      }
    });
  }

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
  XLSX.writeFile(workbook, filename, { compression: true });
};
