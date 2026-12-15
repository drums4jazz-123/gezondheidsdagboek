/* Minimale .xlsx-schrijver met echte Excel-grafieken (geen externe bibliotheken).
   Werkt in de browser (window.GZXlsx) en in Node (module.exports). */
(function (root) {
  'use strict';
  const enc = new TextEncoder();

  /* ---------- ZIP (methode 'stored', zonder compressie) ---------- */
  const CRC_T = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(b) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < b.length; i++) c = CRC_T[(c ^ b[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  function zip(files) {
    const parts = [], central = [];
    let off = 0;
    const now = new Date();
    const dosT = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    const dosD = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    for (const f of files) {
      const nm = enc.encode(f.name);
      const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
      const crc = crc32(data);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true);
      h.setUint16(8, 0, true); h.setUint16(10, dosT, true); h.setUint16(12, dosD, true);
      h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true);
      h.setUint16(26, nm.length, true); h.setUint16(28, 0, true);
      parts.push(new Uint8Array(h.buffer), nm, data);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true);
      c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true); c.setUint16(12, dosT, true);
      c.setUint16(14, dosD, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true);
      c.setUint32(24, data.length, true); c.setUint16(28, nm.length, true);
      c.setUint32(42, off, true);
      central.push(new Uint8Array(c.buffer), nm);
      off += 30 + nm.length + data.length;
    }
    const cdSize = central.reduce((s, a) => s + a.length, 0);
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true);
    e.setUint16(10, files.length, true); e.setUint32(12, cdSize, true); e.setUint32(16, off, true);
    const all = [...parts, ...central, new Uint8Array(e.buffer)];
    const out = new Uint8Array(all.reduce((s, a) => s + a.length, 0));
    let p = 0;
    for (const a of all) { out.set(a, p); p += a.length; }
    return out;
  }

  /* ---------- hulpfuncties ---------- */
  const esc = s => String(s)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  function colName(i) { // 0 -> A
    let s = '';
    i++;
    while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); }
    return s;
  }
  function serial(key) { // 'YYYY-MM-DD' -> Excel-datumgetal
    const [y, m, d] = key.split('-').map(Number);
    return (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000;
  }
  const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const NS_MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const NS_C = 'http://schemas.openxmlformats.org/drawingml/2006/chart';
  const NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main';

  const MED_COLORS = ['E4572E', '17BEBB', 'F3A712', '76B041', 'A23B72', '2E86AB', 'C73E1D', '6C757D'];
  const LEVELS = ['', 'weinig', 'middelmatig', 'veel'];
  const SYM_COLORS = ['E4572E', '2E86AB', 'F3A712', '76B041', 'A23B72', '17BEBB', 'C73E1D', '6C757D'];

  /* ---------- grafiek-onderdelen ---------- */
  function rich(text, sz, bold, rot) {
    return '<c:tx><c:rich><a:bodyPr' + (rot ? ' rot="' + rot + '" vert="horz"' : '') + '/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="' + sz + '" b="' + (bold ? 1 : 0) + '"/></a:pPr>' +
      '<a:r><a:rPr lang="nl-BE" sz="' + sz + '" b="' + (bold ? 1 : 0) + '"/><a:t>' + esc(text) + '</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/>';
  }
  function txPr(sz, rot) {
    return '<c:txPr><a:bodyPr' + (rot ? ' rot="' + rot + '" vert="horz"' : '') + '/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="' + sz + '"/></a:pPr><a:endParaRPr lang="nl-BE"/></a:p></c:txPr>';
  }
  function numRef(f, values, fmt) {
    let pts = '';
    values.forEach((v, i) => { if (v !== null && v !== undefined && v !== '') pts += '<c:pt idx="' + i + '"><c:v>' + v + '</c:v></c:pt>'; });
    return '<c:numRef><c:f>' + f + '</c:f><c:numCache><c:formatCode>' + esc(fmt) + '</c:formatCode><c:ptCount val="' + values.length + '"/>' + pts + '</c:numCache></c:numRef>';
  }
  function txRef(f, name) {
    return '<c:tx><c:strRef><c:f>' + f + '</c:f><c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>' + esc(name) + '</c:v></c:pt></c:strCache></c:strRef></c:tx>';
  }
  function lineSer(idx, s, cat) {
    return '<c:ser><c:idx val="' + idx + '"/><c:order val="' + idx + '"/>' + txRef(s.nameRef, s.name) +
      '<c:spPr><a:ln w="' + (s.width || 28575) + '" cap="rnd"><a:solidFill><a:srgbClr val="' + s.color + '"/></a:solidFill><a:round/></a:ln></c:spPr>' +
      '<c:marker><c:symbol val="circle"/><c:size val="' + (s.marker || 5) + '"/><c:spPr><a:solidFill><a:srgbClr val="' + s.color + '"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr></c:marker>' +
      '<c:cat>' + cat + '</c:cat><c:val>' + numRef(s.ref, s.values, 'General') + '</c:val><c:smooth val="0"/></c:ser>';
  }
  function barSer(idx, s, cat) {
    return '<c:ser><c:idx val="' + idx + '"/><c:order val="' + idx + '"/>' + txRef(s.nameRef, s.name) +
      '<c:spPr><a:solidFill><a:srgbClr val="' + s.color + '"><a:alpha val="55000"/></a:srgbClr></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr>' +
      '<c:invertIfNegative val="0"/><c:cat>' + cat + '</c:cat><c:val>' + numRef(s.ref, s.values, 'General') + '</c:val></c:ser>';
  }
  const grid = '<c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="D9D9D9"/></a:solidFill></a:ln></c:spPr></c:majorGridlines>';
  function catAx(id, cross, del, skip) {
    return '<c:catAx><c:axId val="' + id + '"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="' + (del ? 1 : 0) + '"/><c:axPos val="b"/>' +
      '<c:numFmt formatCode="dd/mm" sourceLinked="0"/><c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/>' +
      (del ? '' : txPr(800, -2700000)) +
      '<c:crossAx val="' + cross + '"/><c:crosses val="autoZero"/><c:auto val="0"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/>' +
      (skip > 1 && !del ? '<c:tickLblSkip val="' + skip + '"/><c:tickMarkSkip val="' + skip + '"/>' : '') +
      '<c:noMultiLvlLbl val="0"/></c:catAx>';
  }
  function valAx(id, cross, o) {
    return '<c:valAx><c:axId val="' + id + '"/><c:scaling><c:orientation val="minMax"/>' +
      (o.max !== undefined ? '<c:max val="' + o.max + '"/>' : '') + (o.min !== undefined ? '<c:min val="' + o.min + '"/>' : '') +
      '</c:scaling><c:delete val="0"/><c:axPos val="' + o.pos + '"/>' + (o.grid ? grid : '') +
      '<c:title>' + rich(o.title, 1000, false, -5400000) + '</c:title>' +
      '<c:numFmt formatCode="' + esc(o.fmt || 'General') + '" sourceLinked="0"/><c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>' + txPr(900) +
      '<c:crossAx val="' + cross + '"/><c:crosses val="' + (o.crossMax ? 'max' : 'autoZero') + '"/><c:crossBetween val="between"/>' +
      (o.major ? '<c:majorUnit val="' + o.major + '"/>' : '') + '</c:valAx>';
  }
  function chartSpace(title, plot) {
    return XML + '<c:chartSpace xmlns:c="' + NS_C + '" xmlns:a="' + NS_A + '" xmlns:r="' + NS_R + '"><c:roundedCorners val="0"/>' +
      '<c:chart><c:title>' + rich(title, 1400, true) + '</c:title><c:autoTitleDeleted val="0"/><c:plotArea><c:layout/>' + plot + '</c:plotArea>' +
      '<c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend><c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart>' +
      '<c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr></c:chartSpace>';
  }

  /* ---------- werkmap ----------
     data = { meds:[{id,name,dose}], symptoms:[{id,name}],
              rows:[{date:'YYYY-MM-DD', score, meds:{id:mg}, sym:{id:1|2|3}, note}] }  (één rij per kalenderdag) */
  function build(data) {
    const meds = data.meds, syms = data.symptoms, rows = data.rows;
    const n = rows.length, last = n + 1;
    const S = "'Gegevens'!";
    const C_DATE = 0, C_SCORE = 1, C_MED0 = 2, C_SYM0 = 2 + meds.length;
    const C_TXT = C_SYM0 + syms.length, C_NOTE = C_TXT + 1;

    // kolommen
    const head = ['Datum', 'Score (/20)', ...meds.map(m => m.name + ' (mg)'), ...syms.map(s => s.name), 'Medicatie', 'Notitie'];
    const cellStr = (r, c, v, s) => '<c r="' + colName(c) + r + '" t="inlineStr"' + (s ? ' s="' + s + '"' : '') + '><is><t xml:space="preserve">' + esc(v) + '</t></is></c>';
    const cellNum = (r, c, v, s) => '<c r="' + colName(c) + r + '"' + (s ? ' s="' + s + '"' : '') + '><v>' + v + '</v></c>';
    let sd = '<row r="1" ht="32" customHeight="1">' + head.map((h, c) => cellStr(1, c, h, 2)).join('') + '</row>';
    rows.forEach((d, i) => {
      const r = i + 2;
      let x = cellNum(r, C_DATE, serial(d.date), 1);
      if (d.score !== null && d.score !== undefined) x += cellNum(r, C_SCORE, d.score);
      meds.forEach((m, j) => { const v = d.meds && d.meds[m.id]; if (v !== undefined && v !== null) x += cellNum(r, C_MED0 + j, v); });
      syms.forEach((s, j) => { const v = d.sym && d.sym[s.id]; if (LEVELS[v]) x += cellStr(r, C_SYM0 + j, LEVELS[v]); });
      const txt = meds.filter(m => d.meds && d.meds[m.id] !== undefined && d.meds[m.id] !== null)
        .map(m => m.name + ' ' + String(d.meds[m.id]).replace('.', ',') + ' mg').join('; ');
      if (txt) x += cellStr(r, C_TXT, txt, 3);
      if (d.note) x += cellStr(r, C_NOTE, d.note, 3);
      sd += '<row r="' + r + '">' + x + '</row>';
    });
    const widths = head.map((h, c) => c === C_DATE ? 12 : c === C_TXT ? 40 : c === C_NOTE ? 40 : Math.max(11, Math.min(24, h.length + 2)));
    const cols = '<cols>' + widths.map((w, c) => '<col min="' + (c + 1) + '" max="' + (c + 1) + '" width="' + w + '" customWidth="1"/>').join('') + '</cols>';
    const lastCol = colName(head.length - 1);
    const sheetData = XML + '<worksheet xmlns="' + NS_MAIN + '" xmlns:r="' + NS_R + '"><dimension ref="A1:' + lastCol + last + '"/>' +
      '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
      '<sheetFormatPr defaultRowHeight="15"/>' + cols + '<sheetData>' + sd + '</sheetData>' +
      '<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/></worksheet>';

    // grafieken
    const ref = c => S + '$' + colName(c) + '$2:$' + colName(c) + '$' + last;
    const nref = c => S + '$' + colName(c) + '$1';
    const dates = rows.map(d => serial(d.date));
    const cat = numRef(ref(C_DATE), dates, 'dd/mm/yyyy');
    const skip = Math.max(1, Math.ceil(n / 45));

    const scoreSer = { name: head[C_SCORE], nameRef: nref(C_SCORE), ref: ref(C_SCORE), values: rows.map(d => d.score ?? null), color: '3A2E8C', width: 34925, marker: 6 };
    let plot1 = '<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>' + lineSer(0, scoreSer, cat) +
      '<c:marker val="1"/><c:axId val="1001"/><c:axId val="1002"/></c:lineChart>';
    // medicatie als % van de standaarddosis, zodat medicamenten met heel verschillende mg-waarden vergelijkbaar blijven
    const G = "'Grafiekdata'!";
    const gref = c => G + '$' + colName(c) + '$2:$' + colName(c) + '$' + last;
    const gnref = c => G + '$' + colName(c) + '$1';
    const base = meds.map(m => {
      if (m.dose > 0) return m.dose;
      let mx = 0; rows.forEach(d => { const v = d.meds && d.meds[m.id]; if (v > mx) mx = v; });
      return mx || 1;
    });
    const pct = (m, j, d) => (d.meds && d.meds[m.id] !== undefined && d.meds[m.id] !== null) ? Math.round(d.meds[m.id] / base[j] * 1000) / 10 : null;
    const G_SYM0 = 1 + meds.length;
    const symVal = (s, d) => (d.sym && LEVELS[d.sym[s.id]]) ? d.sym[s.id] : null;
    const gHead = ['Datum', ...meds.map((m, j) => m.name + ' (% van ' + String(base[j]).replace('.', ',') + ' mg)'),
      ...syms.map(s => s.name + ' (1 = weinig, 2 = middelmatig, 3 = veel)')];
    let gd = '<row r="1" ht="32" customHeight="1">' + gHead.map((h, c) => cellStr(1, c, h, 2)).join('') + '</row>';
    rows.forEach((d, i) => {
      const r = i + 2;
      gd += '<row r="' + r + '">' + cellNum(r, 0, serial(d.date), 1) +
        meds.map((m, j) => { const v = pct(m, j, d); return v === null ? '' : cellNum(r, j + 1, v); }).join('') +
        syms.map((s, j) => { const v = symVal(s, d); return v === null ? '' : cellNum(r, G_SYM0 + j, v); }).join('') + '</row>';
    });
    const sheetG = XML + '<worksheet xmlns="' + NS_MAIN + '" xmlns:r="' + NS_R + '">' +
      '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
      '<sheetFormatPr defaultRowHeight="15"/><cols>' + gHead.map((h, c) => '<col min="' + (c + 1) + '" max="' + (c + 1) + '" width="' + (c ? 30 : 12) + '" customWidth="1"/>').join('') + '</cols>' +
      '<sheetData>' + gd + '</sheetData><pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/></worksheet>';
    if (meds.length) {
      plot1 += '<c:barChart><c:barDir val="col"/><c:grouping val="stacked"/><c:varyColors val="0"/>' +
        meds.map((m, j) => barSer(j + 1, {
          name: gHead[j + 1], nameRef: gnref(j + 1), ref: gref(j + 1),
          values: rows.map(d => pct(m, j, d)), color: MED_COLORS[j % MED_COLORS.length]
        }, cat)).join('') +
        '<c:gapWidth val="40"/><c:overlap val="100"/><c:axId val="1003"/><c:axId val="1004"/></c:barChart>';
    }
    plot1 += catAx(1001, 1002, false, skip) + valAx(1002, 1001, { pos: 'l', min: 0, max: 20, major: 2, grid: true, title: 'Score (/20)' });
    if (meds.length) plot1 += catAx(1003, 1004, true) + valAx(1004, 1003, { pos: 'r', min: 0, crossMax: true, title: 'Medicatie (% van standaarddosis, gestapeld)' });
    const chart1 = chartSpace('Welzijnsscore en medicatie per dag', plot1);

    let chart2 = null;
    if (syms.length) {
      const plot2 = '<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>' +
        syms.map((s, j) => lineSer(j, {
          name: s.name, nameRef: nref(C_SYM0 + j), ref: gref(G_SYM0 + j),
          values: rows.map(d => symVal(s, d)), color: SYM_COLORS[j % SYM_COLORS.length], marker: 8
        }, cat)).join('') +
        '<c:marker val="1"/><c:axId val="2001"/><c:axId val="2002"/></c:lineChart>' +
        catAx(2001, 2002, false, skip) + valAx(2002, 2001, { pos: 'l', min: 1, max: 3, major: 1, grid: true, title: 'Hoeveel last', fmt: '[=1]"weinig";[=2]"middelmatig";"veel"' });
      chart2 = chartSpace('Symptomen per dag', plot2);
    }

    // tekenblad met grafieken
    const wCols = Math.min(60, Math.max(16, Math.ceil(n / 3)));
    const anchor = (id, r0, r1) => '<xdr:twoCellAnchor editAs="oneCell"><xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>' + r0 + '</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>' +
      '<xdr:to><xdr:col>' + wCols + '</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>' + r1 + '</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>' +
      '<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="' + (id + 1) + '" name="Grafiek ' + id + '"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>' +
      '<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="' + NS_C + '">' +
      '<c:chart xmlns:c="' + NS_C + '" xmlns:r="' + NS_R + '" r:id="rId' + id + '"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>';
    const drawing = XML + '<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="' + NS_A + '">' +
      anchor(1, 3, 27) + (chart2 ? anchor(2, 29, 50) : '') + '</xdr:wsDr>';
    const drawingRels = XML + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="' + NS_R + '/chart" Target="../charts/chart1.xml"/>' +
      (chart2 ? '<Relationship Id="rId2" Type="' + NS_R + '/chart" Target="../charts/chart2.xml"/>' : '') + '</Relationships>';
    const period = n ? fmtDate(rows[0].date) + ' tot ' + fmtDate(rows[n - 1].date) : '';
    const sheetCharts = XML + '<worksheet xmlns="' + NS_MAIN + '" xmlns:r="' + NS_R + '"><sheetViews><sheetView tabSelected="1" workbookViewId="0"/></sheetViews>' +
      '<sheetFormatPr defaultRowHeight="15"/><sheetData>' +
      '<row r="1">' + cellStr(1, 0, 'Gezondheidsdagboek', 4) + '</row>' +
      '<row r="2">' + cellStr(2, 0, 'Periode: ' + period + ' · gegevens op blad "Gegevens"') + '</row>' +
      '</sheetData><pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/><drawing r:id="rId1"/></worksheet>';
    const sheetChartsRels = XML + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="' + NS_R + '/drawing" Target="../drawings/drawing1.xml"/></Relationships>';

    const styles = XML + '<styleSheet xmlns="' + NS_MAIN + '"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>' +
      '<fonts count="3"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="16"/><name val="Calibri"/><family val="2"/></font></fonts>' +
      '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF3A2E8C"/><bgColor indexed="64"/></patternFill></fill></fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
      '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
      '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>' +
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' +
      '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>' +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

    const workbook = XML + '<workbook xmlns="' + NS_MAIN + '" xmlns:r="' + NS_R + '"><bookViews><workbookView activeTab="0"/></bookViews>' +
      '<sheets><sheet name="Grafieken" sheetId="1" r:id="rId1"/><sheet name="Gegevens" sheetId="2" r:id="rId2"/>' + (meds.length || syms.length ? '<sheet name="Grafiekdata" sheetId="3" r:id="rId4"/>' : '') + '</sheets></workbook>';
    const wbRels = XML + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="' + NS_R + '/worksheet" Target="worksheets/sheet1.xml"/>' +
      '<Relationship Id="rId2" Type="' + NS_R + '/worksheet" Target="worksheets/sheet2.xml"/>' +
      '<Relationship Id="rId3" Type="' + NS_R + '/styles" Target="styles.xml"/>' +
      (meds.length || syms.length ? '<Relationship Id="rId4" Type="' + NS_R + '/worksheet" Target="worksheets/sheet3.xml"/>' : '') + '</Relationships>';
    const rootRels = XML + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="' + NS_R + '/officeDocument" Target="xl/workbook.xml"/></Relationships>';
    const ct = XML + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      '<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>' +
      '<Override PartName="/xl/charts/chart1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>' +
      (meds.length || syms.length ? '<Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' : '') +
      (chart2 ? '<Override PartName="/xl/charts/chart2.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>' : '') +
      '</Types>';

    const files = [
      { name: '[Content_Types].xml', data: ct },
      { name: '_rels/.rels', data: rootRels },
      { name: 'xl/workbook.xml', data: workbook },
      { name: 'xl/_rels/workbook.xml.rels', data: wbRels },
      { name: 'xl/styles.xml', data: styles },
      { name: 'xl/worksheets/sheet1.xml', data: sheetCharts },
      { name: 'xl/worksheets/_rels/sheet1.xml.rels', data: sheetChartsRels },
      { name: 'xl/worksheets/sheet2.xml', data: sheetData },
      { name: 'xl/drawings/drawing1.xml', data: drawing },
      { name: 'xl/drawings/_rels/drawing1.xml.rels', data: drawingRels },
      { name: 'xl/charts/chart1.xml', data: chart1 }
    ];
    if (chart2) files.push({ name: 'xl/charts/chart2.xml', data: chart2 });
    if (meds.length || syms.length) files.push({ name: 'xl/worksheets/sheet3.xml', data: sheetG });
    return zip(files);
  }
  function fmtDate(key) { const [y, m, d] = key.split('-'); return d + '/' + m + '/' + y; }

  const api = { build, zip, crc32, colName, serial };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GZXlsx = api;
})(typeof self !== 'undefined' ? self : this);
