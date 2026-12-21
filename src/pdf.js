// Writes a one-page US Letter PDF that holds a single JPEG picture.
//
// A PDF is a list of numbered objects followed by a table of where each one
// starts. One full-page picture needs just five objects, so no library.

const PAGE = { width: 612, height: 792 }; // US Letter in points

export function pictureToPdf(jpeg, pixelWidth, pixelHeight) {
  const parts = [];
  const offsets = [];
  let length = 0;
  const write = (data) => {
    const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
    parts.push(bytes);
    length += bytes.length;
  };
  const object = (number, ...body) => {
    offsets[number] = length;
    write(`${number} 0 obj\n`);
    body.forEach(write);
    write('\nendobj\n');
  };

  const drawPicture = `q ${PAGE.width} 0 0 ${PAGE.height} 0 0 cm /Picture Do Q`;

  write('%PDF-1.4\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  object(
    3,
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.width} ${PAGE.height}] ` +
      '/Resources << /XObject << /Picture 4 0 R >> >> /Contents 5 0 R >>',
  );
  object(
    4,
    `<< /Type /XObject /Subtype /Image /Width ${pixelWidth} /Height ${pixelHeight} ` +
      `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
    jpeg,
    '\nendstream',
  );
  object(5, `<< /Length ${drawPicture.length} >>\nstream\n${drawPicture}\nendstream`);

  const tableStart = length;
  write(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (const offset of offsets.slice(1)) write(`${String(offset).padStart(10, '0')} 00000 n \n`);
  write(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${tableStart}\n%%EOF\n`);

  return new Blob(parts, { type: 'application/pdf' });
}
