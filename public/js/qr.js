// Self-contained ISO/IEC 18004 QR Code encoder (Byte mode, Error Correction Level M, Versions 1-12)
// Exposes window.generateQrSvg(text, size = 220)

(function (global) {
  'use strict';

  // GF(256) lookup tables with primitive polynomial 0x11D
  var GF_EXP = new Uint8Array(512);
  var GF_LOG = new Uint8Array(256);
  (function initGaloisField() {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) {
        x ^= 0x11d;
      }
    }
    for (var j = 255; j < 512; j++) {
      GF_EXP[j] = GF_EXP[j - 255];
    }
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGeneratorPoly(degree) {
    var poly = [1];
    for (var i = 0; i < degree; i++) {
      var next = new Array(poly.length + 1);
      for (var k = 0; k < next.length; k++) next[k] = 0;
      var root = GF_EXP[i];
      for (var j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], root);
      }
      poly = next;
    }
    return poly;
  }

  function rsComputeRemainder(data, ecCount) {
    var gen = rsGeneratorPoly(ecCount);
    var rem = new Uint8Array(ecCount);
    for (var i = 0; i < data.length; i++) {
      var factor = data[i] ^ rem[0];
      for (var j = 0; j < ecCount - 1; j++) {
        rem[j] = rem[j + 1];
      }
      rem[ecCount - 1] = 0;
      if (factor !== 0) {
        for (var k = 0; k < ecCount; k++) {
          rem[k] ^= gfMul(gen[k + 1], factor);
        }
      }
    }
    return rem;
  }

  // ISO/IEC 18004 Error Correction Level M parameters for Versions 1..12
  var VERSION_SPECS = [
    null,
    { version: 1, size: 21, ecPerBlock: 10, blocks: [[1, 16]], alignment: [] },
    { version: 2, size: 25, ecPerBlock: 16, blocks: [[1, 28]], alignment: [6, 18] },
    { version: 3, size: 29, ecPerBlock: 26, blocks: [[1, 44]], alignment: [6, 22] },
    { version: 4, size: 33, ecPerBlock: 18, blocks: [[2, 32]], alignment: [6, 26] },
    { version: 5, size: 37, ecPerBlock: 24, blocks: [[2, 43]], alignment: [6, 30] },
    { version: 6, size: 41, ecPerBlock: 16, blocks: [[4, 27]], alignment: [6, 34] },
    { version: 7, size: 45, ecPerBlock: 18, blocks: [[4, 31]], alignment: [6, 22, 38] },
    { version: 8, size: 49, ecPerBlock: 22, blocks: [[2, 38], [2, 39]], alignment: [6, 24, 42] },
    { version: 9, size: 53, ecPerBlock: 22, blocks: [[3, 36], [2, 37]], alignment: [6, 26, 46] },
    { version: 10, size: 57, ecPerBlock: 26, blocks: [[4, 43], [1, 44]], alignment: [6, 28, 50] },
    { version: 11, size: 61, ecPerBlock: 30, blocks: [[1, 50], [4, 51]], alignment: [6, 30, 54] },
    { version: 12, size: 65, ecPerBlock: 22, blocks: [[6, 36], [2, 37]], alignment: [6, 32, 58] },
  ];

  function toUtf8Bytes(text) {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(text);
    }
    var bytes = [];
    for (var i = 0; i < text.length; i++) {
      var code = text.charCodeAt(i);
      if (code < 0x80) {
        bytes.push(code);
      } else if (code < 0x800) {
        bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
      } else if (code < 0xd800 || code >= 0xe000) {
        bytes.push(
          0xe0 | (code >> 12),
          0x80 | ((code >> 6) & 0x3f),
          0x80 | (code & 0x3f)
        );
      } else {
        i++;
        var cp = 0x10000 + (((code & 0x3ff) << 10) | (text.charCodeAt(i) & 0x3ff));
        bytes.push(
          0xf0 | (cp >> 18),
          0x80 | ((cp >> 12) & 0x3f),
          0x80 | ((cp >> 6) & 0x3f),
          0x80 | (cp & 0x3f)
        );
      }
    }
    return new Uint8Array(bytes);
  }

  function totalDataCapacity(spec) {
    var total = 0;
    for (var i = 0; i < spec.blocks.length; i++) {
      total += spec.blocks[i][0] * spec.blocks[i][1];
    }
    return total;
  }

  function selectVersion(byteLength) {
    for (var v = 1; v < VERSION_SPECS.length; v++) {
      var spec = VERSION_SPECS[v];
      var countBits = v <= 9 ? 8 : 16;
      var neededBits = 4 + countBits + byteLength * 8;
      if (neededBits <= totalDataCapacity(spec) * 8) {
        return spec;
      }
    }
    return null;
  }

  function buildDataCodewords(bytes, spec) {
    var capacityBytes = totalDataCapacity(spec);
    var capacityBits = capacityBytes * 8;
    var countBits = spec.version <= 9 ? 8 : 16;
    var bits = [];

    function pushBits(val, len) {
      for (var i = len - 1; i >= 0; i--) {
        bits.push((val >>> i) & 1);
      }
    }

    // Mode indicator: Byte mode (0100)
    pushBits(0x4, 4);
    // Character count indicator
    pushBits(bytes.length, countBits);
    // Data bytes
    for (var i = 0; i < bytes.length; i++) {
      pushBits(bytes[i], 8);
    }
    // Terminator (up to 4 zero bits)
    var termLen = Math.min(4, capacityBits - bits.length);
    for (var t = 0; t < termLen; t++) {
      bits.push(0);
    }
    // Pad to byte boundary
    while (bits.length % 8 !== 0) {
      bits.push(0);
    }

    var codewords = new Uint8Array(capacityBytes);
    var cwIndex = 0;
    for (var b = 0; b < bits.length; b += 8) {
      var byteVal = 0;
      for (var k = 0; k < 8; k++) {
        byteVal = (byteVal << 1) | bits[b + k];
      }
      codewords[cwIndex++] = byteVal;
    }

    // Pad alternating 0xEC, 0x11
    var padToggle = 0;
    while (cwIndex < capacityBytes) {
      codewords[cwIndex++] = padToggle === 0 ? 0xec : 0x11;
      padToggle ^= 1;
    }

    return codewords;
  }

  function buildFinalCodewords(dataCodewords, spec) {
    var dataBlocks = [];
    var ecBlocks = [];
    var offset = 0;
    var maxDataLen = 0;

    for (var g = 0; g < spec.blocks.length; g++) {
      var blockCount = spec.blocks[g][0];
      var dataLen = spec.blocks[g][1];
      if (dataLen > maxDataLen) maxDataLen = dataLen;
      for (var b = 0; b < blockCount; b++) {
        var slice = dataCodewords.subarray(offset, offset + dataLen);
        offset += dataLen;
        dataBlocks.push(slice);
        ecBlocks.push(rsComputeRemainder(slice, spec.ecPerBlock));
      }
    }

    var result = [];
    for (var i = 0; i < maxDataLen; i++) {
      for (var d = 0; d < dataBlocks.length; d++) {
        if (i < dataBlocks[d].length) {
          result.push(dataBlocks[d][i]);
        }
      }
    }
    for (var e = 0; e < spec.ecPerBlock; e++) {
      for (var c = 0; c < ecBlocks.length; c++) {
        result.push(ecBlocks[c][e]);
      }
    }

    return new Uint8Array(result);
  }

  function createMatrix(size) {
    var m = new Array(size);
    for (var r = 0; r < size; r++) {
      m[r] = new Uint8Array(size);
    }
    return m;
  }

  function setModule(modules, isFunction, r, c, dark) {
    modules[r][c] = dark ? 1 : 0;
    isFunction[r][c] = 1;
  }

  function drawFinderPattern(modules, isFunction, top, left, size) {
    for (var dr = -1; dr <= 7; dr++) {
      for (var dc = -1; dc <= 7; dc++) {
        var r = top + dr;
        var c = left + dc;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        var inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        var dark =
          inOuter &&
          (dr === 0 ||
            dr === 6 ||
            dc === 0 ||
            dc === 6 ||
            (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setModule(modules, isFunction, r, c, dark);
      }
    }
  }

  function drawAlignmentPattern(modules, isFunction, centerR, centerC) {
    for (var dr = -2; dr <= 2; dr++) {
      for (var dc = -2; dc <= 2; dc++) {
        var dist = Math.max(Math.abs(dr), Math.abs(dc));
        setModule(modules, isFunction, centerR + dr, centerC + dc, dist !== 1);
      }
    }
  }

  function computeFormatBits(maskPattern) {
    // Error Correction Level M indicator is 00 (binary)
    var data = (0x0 << 3) | (maskPattern & 0x7);
    var rem = data;
    for (var i = 0; i < 10; i++) {
      rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    }
    return ((data << 10) | rem) ^ 0x5412;
  }

  function computeVersionBits(version) {
    var rem = version;
    for (var i = 0; i < 12; i++) {
      rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    }
    return (version << 12) | rem;
  }

  function drawFormatBits(modules, isFunction, size, maskPattern) {
    var bits = computeFormatBits(maskPattern);

    // Top-left horizontal + vertical
    for (var i = 0; i <= 5; i++) {
      setModule(modules, isFunction, 8, i, ((bits >>> (14 - i)) & 1) !== 0);
    }
    setModule(modules, isFunction, 8, 7, ((bits >>> 8) & 1) !== 0);
    setModule(modules, isFunction, 8, 8, ((bits >>> 7) & 1) !== 0);
    setModule(modules, isFunction, 7, 8, ((bits >>> 6) & 1) !== 0);
    for (var j = 0; j <= 5; j++) {
      setModule(modules, isFunction, 5 - j, 8, ((bits >>> (5 - j)) & 1) !== 0);
    }

    // Bottom-left vertical + top-right horizontal
    for (var k = 0; k < 7; k++) {
      setModule(modules, isFunction, size - 1 - k, 8, ((bits >>> (14 - k)) & 1) !== 0);
    }
    for (var m = 0; m < 8; m++) {
      setModule(modules, isFunction, 8, size - 8 + m, ((bits >>> (7 - m)) & 1) !== 0);
    }
  }

  function drawVersionBits(modules, isFunction, size, version) {
    if (version < 7) return;
    var bits = computeVersionBits(version);
    for (var i = 0; i < 18; i++) {
      var dark = ((bits >>> i) & 1) !== 0;
      var a = Math.floor(i / 3);
      var b = i % 3;
      setModule(modules, isFunction, a, size - 11 + b, dark);
      setModule(modules, isFunction, size - 11 + b, a, dark);
    }
  }

  function drawFunctionPatterns(modules, isFunction, spec) {
    var size = spec.size;

    // Timing patterns
    for (var i = 0; i < size; i++) {
      setModule(modules, isFunction, 6, i, i % 2 === 0);
      setModule(modules, isFunction, i, 6, i % 2 === 0);
    }

    // Finder patterns + separators
    drawFinderPattern(modules, isFunction, 0, 0, size);
    drawFinderPattern(modules, isFunction, 0, size - 7, size);
    drawFinderPattern(modules, isFunction, size - 7, 0, size);

    // Alignment patterns
    var pos = spec.alignment;
    for (var r = 0; r < pos.length; r++) {
      for (var c = 0; c < pos.length; c++) {
        var isTopLeft = r === 0 && c === 0;
        var isTopRight = r === 0 && c === pos.length - 1;
        var isBottomLeft = r === pos.length - 1 && c === 0;
        if (!isTopLeft && !isTopRight && !isBottomLeft) {
          drawAlignmentPattern(modules, isFunction, pos[r], pos[c]);
        }
      }
    }

    // Dark module (always dark)
    setModule(modules, isFunction, size - 8, 8, true);

    // Reserve format and version areas
    drawFormatBits(modules, isFunction, size, 0);
    drawVersionBits(modules, isFunction, size, spec.version);
  }

  function placeDataBits(modules, isFunction, size, codewords) {
    var bitIndex = 0;
    var totalBits = codewords.length * 8;
    var upward = true;

    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < size; vert++) {
        var r = upward ? size - 1 - vert : vert;
        for (var j = 0; j < 2; j++) {
          var c = right - j;
          if (!isFunction[r][c]) {
            var bit = 0;
            if (bitIndex < totalBits) {
              bit = (codewords[bitIndex >>> 3] >>> (7 - (bitIndex & 7))) & 1;
              bitIndex++;
            }
            modules[r][c] = bit;
          }
        }
      }
      upward = !upward;
    }
  }

  function maskCondition(mask, r, c) {
    switch (mask) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: return false;
    }
  }

  function applyMask(modules, isFunction, size, mask) {
    for (var r = 0; r < size; r++) {
      for (var c = 0; c < size; c++) {
        if (!isFunction[r][c] && maskCondition(mask, r, c)) {
          modules[r][c] ^= 1;
        }
      }
    }
  }

  function computePenalty(modules, size) {
    var penalty = 0;

    // Rule 1: Adjacent runs of 5+ same-color modules in rows and columns
    for (var r = 0; r < size; r++) {
      var runColor = modules[r][0];
      var runLen = 1;
      for (var c = 1; c < size; c++) {
        if (modules[r][c] === runColor) {
          runLen++;
        } else {
          if (runLen >= 5) penalty += 3 + (runLen - 5);
          runColor = modules[r][c];
          runLen = 1;
        }
      }
      if (runLen >= 5) penalty += 3 + (runLen - 5);
    }

    for (var col = 0; col < size; col++) {
      var cRunColor = modules[0][col];
      var cRunLen = 1;
      for (var row = 1; row < size; row++) {
        if (modules[row][col] === cRunColor) {
          cRunLen++;
        } else {
          if (cRunLen >= 5) penalty += 3 + (cRunLen - 5);
          cRunColor = modules[row][col];
          cRunLen = 1;
        }
      }
      if (cRunLen >= 5) penalty += 3 + (cRunLen - 5);
    }

    // Rule 2: 2x2 blocks of same color
    for (var r2 = 0; r2 < size - 1; r2++) {
      for (var c2 = 0; c2 < size - 1; c2++) {
        var v = modules[r2][c2];
        if (
          v === modules[r2][c2 + 1] &&
          v === modules[r2 + 1][c2] &&
          v === modules[r2 + 1][c2 + 1]
        ) {
          penalty += 3;
        }
      }
    }

    // Rule 3: Finder-like 1:1:3:1:1 patterns with 4 light modules on either side
    function matchesFinderRow(rowArr, start) {
      var p1 =
        rowArr[start] === 1 &&
        rowArr[start + 1] === 0 &&
        rowArr[start + 2] === 1 &&
        rowArr[start + 3] === 1 &&
        rowArr[start + 4] === 1 &&
        rowArr[start + 5] === 0 &&
        rowArr[start + 6] === 1 &&
        rowArr[start + 7] === 0 &&
        rowArr[start + 8] === 0 &&
        rowArr[start + 9] === 0 &&
        rowArr[start + 10] === 0;
      var p2 =
        rowArr[start] === 0 &&
        rowArr[start + 1] === 0 &&
        rowArr[start + 2] === 0 &&
        rowArr[start + 3] === 0 &&
        rowArr[start + 4] === 1 &&
        rowArr[start + 5] === 0 &&
        rowArr[start + 6] === 1 &&
        rowArr[start + 7] === 1 &&
        rowArr[start + 8] === 1 &&
        rowArr[start + 9] === 0 &&
        rowArr[start + 10] === 1;
      return p1 || p2;
    }

    for (var r3 = 0; r3 < size; r3++) {
      for (var c3 = 0; c3 <= size - 11; c3++) {
        if (matchesFinderRow(modules[r3], c3)) penalty += 40;
      }
    }

    var colBuf = new Uint8Array(size);
    for (var c4 = 0; c4 < size; c4++) {
      for (var r4 = 0; r4 < size; r4++) colBuf[r4] = modules[r4][c4];
      for (var r5 = 0; r5 <= size - 11; r5++) {
        if (matchesFinderRow(colBuf, r5)) penalty += 40;
      }
    }

    // Rule 4: Proportion of dark modules
    var darkCount = 0;
    for (var rd = 0; rd < size; rd++) {
      for (var cd = 0; cd < size; cd++) {
        darkCount += modules[rd][cd];
      }
    }
    var total = size * size;
    var k = Math.floor(Math.abs(darkCount * 20 - total * 10) / total);
    penalty += k * 10;

    return penalty;
  }

  function encodeQrMatrix(text) {
    var input = typeof text === 'string' ? text : String(text || '');
    var bytes = toUtf8Bytes(input);
    var spec = selectVersion(bytes.length);
    if (!spec) {
      throw new Error('Input exceeds maximum QR code capacity.');
    }

    var dataCodewords = buildDataCodewords(bytes, spec);
    var finalCodewords = buildFinalCodewords(dataCodewords, spec);
    var size = spec.size;

    var modules = createMatrix(size);
    var isFunction = createMatrix(size);

    drawFunctionPatterns(modules, isFunction, spec);
    placeDataBits(modules, isFunction, size, finalCodewords);

    var bestMask = 0;
    var minPenalty = Infinity;

    for (var mask = 0; mask < 8; mask++) {
      applyMask(modules, isFunction, size, mask);
      drawFormatBits(modules, isFunction, size, mask);
      var penalty = computePenalty(modules, size);
      if (penalty < minPenalty) {
        minPenalty = penalty;
        bestMask = mask;
      }
      applyMask(modules, isFunction, size, mask);
    }

    applyMask(modules, isFunction, size, bestMask);
    drawFormatBits(modules, isFunction, size, bestMask);

    return modules;
  }

  function generateQrSvg(text, size) {
    var pxSize = typeof size === 'number' && size > 0 ? Math.round(size) : 220;
    var modules = encodeQrMatrix(text);
    var count = modules.length;
    var quiet = 4;
    var viewSize = count + quiet * 2;

    var parts = [];
    for (var r = 0; r < count; r++) {
      var row = modules[r];
      var c = 0;
      while (c < count) {
        if (row[c]) {
          var start = c;
          while (c < count && row[c]) c++;
          var runLen = c - start;
          parts.push('M' + (start + quiet) + ',' + (r + quiet) + 'h' + runLen + 'v1h-' + runLen + 'z');
        } else {
          c++;
        }
      }
    }

    return (
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
      viewSize +
      ' ' +
      viewSize +
      '" width="' +
      pxSize +
      '" height="' +
      pxSize +
      '" shape-rendering="crispEdges" role="img" aria-label="QR code">' +
      '<rect width="' +
      viewSize +
      '" height="' +
      viewSize +
      '" fill="#FFFFFF"/>' +
      '<path d="' +
      parts.join('') +
      '" fill="#111111"/>' +
      '</svg>'
    );
  }

  global.generateQrSvg = generateQrSvg;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { generateQrSvg: generateQrSvg, encodeQrMatrix: encodeQrMatrix };
  }
})(typeof window !== 'undefined' ? window : globalThis);
