/* Loon test: replace only the observed YKC lottery banner PNG. */
var url = $request.url.split('?')[0];
if ($request.method === 'GET' && url === 'https://static-cdn.ykccn.com/res/projects/prod/wap/lottoryShakeIcon.png') {
  // A fully transparent 96 × 102 PNG, matching the original dimensions.
  var pngHex = '89504e470d0a1a0a0000000d494844520000006000000066080600000034c194' +
    '250000003d4944415478daedc13101000000c2a0f54f6d076fa0000000000000' +
    '0000000000000000000000000000000000000000000000000000000000000000' +
    '1e03996600010d073ab00000000049454e44ae426082';
  var png = new Uint8Array(pngHex.length / 2);
  for (var i = 0; i < png.length; i++) png[i] = parseInt(pngHex.substr(i * 2, 2), 16);
  $done({ response: {
    status: 200,
    headers: { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' },
    body: png
  } });
} else {
  $done({});
}
