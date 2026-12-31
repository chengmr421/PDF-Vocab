// A real two-page PDF. Page 1 has Courier text at known physical coordinates.
// Page 2 defaults to a bitmap, or can repeat a text header for margin tests.
module.exports = function fixture(count = 2, outline = false, lines, secondLines) {
  const stream = (value, meta = '') => '<< ' + meta + ' /Length ' + value.length + ' >>\nstream\n' + value + '\nendstream';
  const courier = rows => 'BT /F1 16 Tf 45 678 Td '+rows.map(line=>'('+line+') Tj').join(' 0 -38 Td ')+' ET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 2 /Kids [3 0 R 4 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 576 756] /Resources << /Font << /F1 5 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 576 756] /Resources << /XObject << /Im 8 0 R >> >> /Contents 7 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>',
    stream(lines ? courier(lines) :
      'BT /F1 16 Tf 45 678 Td (The forest is far away.) Tj 0 -38 Td (We walked through a forest at dawn.) Tj 0 -38 Td (Please look up the meaning of this) Tj 0 -22 Td (word before you leave.) Tj 0 -38 Td (Some palebluesky is visible.) Tj 0 -38 Td (His obsession began in July.) Tj 0 -38 Td (We saw bioluminescence at night.) Tj 0 -38 Td (Try adjectives today.) Tj 0 -38 Td (The plan is viable.) Tj 0 -38 Td (We diagnosed his obsessions.) Tj 0 -38 Td (The children picked up leaves.) Tj 0 -38 Td (The teacher excused his absence.) Tj ET'),
    stream('q 360 0 0 240 60 430 cm /Im Do Q'),
    stream('558866fada8899bba6224477fada88448855>', '/Type /XObject /Subtype /Image /Width 3 /Height 2 /BitsPerComponent 8 /ColorSpace /DeviceRGB /Filter /ASCIIHexDecode')
  ];
  if (secondLines) {
    objects[3] = objects[2].replace('/Contents 6 0 R','/Contents 7 0 R');
    objects[6] = stream(courier(secondLines));
  }
  if (count > 2) {
    const kids = ['3 0 R','4 0 R'];
    for (let n = 3; n <= count; n++) {
      const id = objects.length + 1;
      const [w,h] = n % 4 === 0 ? [756,475] : n % 3 === 0 ? [510,690] : [576,756];
      kids.push(id+' 0 R');
      objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+ w +' '+h+'] /Resources << /Font << /F1 5 0 R >> >> /Contents '+(id+1)+' 0 R >>',
        stream('BT /F1 16 Tf 45 '+(h-78)+' Td (Page '+n+'. We walked through the forest.) Tj ET'));
    }
    objects[1]='<< /Type /Pages /Count '+count+' /Kids ['+kids.join(' ')+'] >>';
  }
  if (outline && count >= 5) {
    const base = objects.length + 1;
    const ref = i => (base+i)+' 0 R';
    objects[0]='<< /Type /Catalog /Pages 2 0 R /Outlines '+ref(0)+' /Dests << /Appendix [13 0 R /Fit] >> >>';
    objects.push(
      '<< /Type /Outlines /Count 4 /First '+ref(1)+' /Last '+ref(4)+' >>',
      '<< /Title (Introduction) /Parent '+ref(0)+' /First '+ref(2)+' /Last '+ref(2)+' /Count 1 /Dest [3 0 R /Fit] /Next '+ref(3)+' >>',
      '<< /Title (Methods) /Parent '+ref(1)+' /Dest [9 0 R /XYZ 0 512 null] >>',
      '<< /Title (Appendix) /Parent '+ref(0)+' /Dest /Appendix /Prev '+ref(1)+' /Next '+ref(4)+' >>',
      '<< /Title (Website) /Parent '+ref(0)+' /Prev '+ref(3)+' /A << /S /URI /URI (https://example.org/) >> >>'
    );
  }
  let body = '%PDF-1.4\n';
  const positions = [];
  for (let i=0; i<objects.length; i++) {
    positions.push(body.length);
    body += (i+1) + ' 0 obj\n' + objects[i] + '\nendobj\n';
  }
  const offset = body.length;
  body += 'xref\n0 ' + (objects.length+1) + '\n0000000000 65535 f \n';
  for (const n of positions) body += String(n).padStart(10,'0') + ' 00000 n \n';
  return Buffer.from(body + 'trailer\n<< /Root 1 0 R /Size ' + (objects.length+1) + ' >>\nstartxref\n' + offset + '\n%%EOF\n');
};
