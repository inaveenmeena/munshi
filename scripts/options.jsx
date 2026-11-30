// Builds web/public/options.html: four direction mockups of the home screen.
import fs from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { Munshi } from '../web/src/Munshi.jsx';
const m = (ex, size, framed = false, fill = '#fffdf8') => renderToStaticMarkup(<Munshi expression={ex} size={size} framed={framed} title="" />).replaceAll('var(--mascot-fill, #fffdf8)', fill);

const html = `<!doctype html><html lang="hi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Munshi · direction options</title>
<link href="https://fonts.googleapis.com/css2?family=Mukta:wght@400;500;600;700;800&family=Kalam:wght@400;700&family=Baloo+2:wght@500;700;800&family=IBM+Plex+Mono:wght@500;600&family=Khand:wght@500;600;700&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box} body{margin:0;background:#d9d4c7;font-family:Mukta,sans-serif;color:#252923;padding:24px}
h1{font:700 22px Mukta;margin:0 0 4px} .intro{margin:0 0 20px;color:#4a4f46}
.row{display:flex;gap:28px;flex-wrap:wrap;align-items:flex-start}
.opt{width:360px} .opt h2{font:700 18px Mukta;margin:0 0 2px} .opt p.d{margin:0 0 10px;font-size:14px;color:#4a4f46;line-height:1.4;min-height:58px}
.phone{width:360px;height:760px;border-radius:28px;overflow:hidden;position:relative;box-shadow:0 18px 40px rgb(0 0 0/22%);border:6px solid #1c1e1b}
.num{font-variant-numeric:tabular-nums}
svg.munshi{display:block}

/* ---------- A: kachcha bill (carbon bill book) */
.A{background:#f4f0e6}
.A .hd{display:flex;justify-content:space-between;align-items:center;padding:14px 16px;border-bottom:1.5px solid #252923}
.A .hd b{font:700 22px Mukta}.A .hd span{font:500 12px 'IBM Plex Mono';color:#3b4a8c}
.A .voice{display:flex;gap:12px;align-items:center;padding:14px 16px}
.A .face{width:70px;height:70px;border:2px solid #252923;border-radius:6px;background:#fffdf8;display:grid;place-items:end center;overflow:hidden}
.A .q{font:400 21px Kalam;color:#2b3a86;line-height:1.25}
.A .mic{margin:0 16px;height:54px;border-radius:6px;background:#252923;color:#f4f0e6;display:flex;align-items:center;justify-content:center;gap:10px;font:700 17px Mukta}
.A .pad{margin:16px;background:#fffdf8;border:1.5px solid #252923;position:relative}
.A .pad:before{content:'';position:absolute;inset:6px -6px -6px 6px;background:#f2c9cf;border:1.5px solid #252923;z-index:-1}
.A .padhd{display:flex;justify-content:space-between;padding:8px 12px;border-bottom:1.5px dashed #252923;font:600 12px 'IBM Plex Mono'}
.A .line{display:flex;justify-content:space-between;padding:9px 12px;border-bottom:1px solid #d7d0bf;font-size:15px}
.A .line b{font:700 22px Kalam;color:#2b3a86}
.A .tot{display:flex;justify-content:space-between;align-items:baseline;padding:12px;background:#252923;color:#f4f0e6}
.A .tot b{font:800 30px Mukta}
.A .slip{margin:16px;border:1.5px solid #252923;background:#fffdf8;padding:12px;transform:rotate(-1.2deg)}
.A .slip .no{font:600 11px 'IBM Plex Mono';color:#a33}
.A .slip .amt{font:700 34px Kalam;color:#2b3a86} .A .slip .act{display:flex;gap:8px;margin-top:8px}
.A .btn{flex:1;height:44px;border:1.5px solid #252923;display:grid;place-items:center;font-weight:700;background:#fffdf8}.A .btn.p{background:#2b3a86;color:#fff;border-color:#2b3a86}

/* ---------- B: boarding pass */
.B{background:#eef0ec}
.B .hd{display:flex;align-items:center;gap:10px;padding:14px 16px;background:#16201a;color:#e7ece5}
.B .hd b{font:700 18px Mukta;flex:1}.B .hd .st{font:600 11px 'IBM Plex Mono';color:#9fd3a8}
.B .board{background:#16201a;color:#e7ece5;padding:6px 16px 18px}
.B .board .k{font:600 11px 'IBM Plex Mono';letter-spacing:.08em;color:#8a978d}
.B .board .big{font:700 54px Khand;line-height:1}
.B .grid{display:grid;grid-template-columns:1fr 1fr;gap:1px;background:#33403a;margin-top:12px;border:1px solid #33403a}
.B .grid div{background:#16201a;padding:8px 10px}.B .grid b{display:block;font:600 22px Khand}
.B .grid .warn b{color:#f0b46c}
.B .ask{display:flex;align-items:center;gap:12px;margin:14px 16px;background:#fff;border-radius:14px;padding:10px 12px}
.B .ask .face{width:56px;height:56px;border-radius:999px;background:#fffdf8;border:2px solid #16201a;display:grid;place-items:end center;overflow:hidden;flex:none}
.B .ask .t{flex:1;font-size:16px;line-height:1.3}.B .mic{width:52px;height:52px;border-radius:999px;background:#16201a;color:#fff;display:grid;place-items:center;flex:none}
.B .pass{margin:0 16px;background:#fff;border-radius:14px;overflow:hidden;box-shadow:0 2px 0 #d5dad3}
.B .pass .top{display:flex;justify-content:space-between;padding:12px 14px}
.B .pass .top .k{font:600 10px 'IBM Plex Mono';color:#6b756e;letter-spacing:.08em}.B .pass .top b{display:block;font:700 22px Mukta}
.B .tear{height:0;border-top:2px dashed #c9cfc8;margin:0 10px;position:relative}
.B .pass .bot{display:flex;justify-content:space-between;align-items:center;padding:12px 14px}
.B .pass .amt{font:700 40px Khand}.B .code{font:600 10px 'IBM Plex Mono';color:#6b756e}
.B .act{display:flex;gap:8px;padding:0 14px 14px}.B .btn{flex:1;height:46px;border-radius:10px;border:1.5px solid #16201a;display:grid;place-items:center;font-weight:700}.B .btn.p{background:#16201a;color:#fff}

/* ---------- C: guide map lobes */
.C{background:#f5f1e4}
.C .lobe1{background:#8ed462;border-radius:0 0 46% 46%/0 0 60px 60px;padding:16px 16px 34px}
.C .hd{display:flex;justify-content:space-between;align-items:center}.C .hd b{font:800 24px 'Baloo 2';letter-spacing:-.02em}
.C .pill{background:#2c2e2a;color:#f5f1e4;border-radius:999px;padding:4px 12px;font:700 13px 'Baloo 2'}
.C .hero{display:flex;align-items:flex-end;gap:10px;margin-top:10px}
.C .face{width:100px;height:100px;border-radius:999px;background:#f5f1e4;display:grid;place-items:end center;overflow:hidden;border:3px solid #2c2e2a;flex:none}
.C .speech{background:#f5f1e4;border-radius:22px 22px 22px 4px;padding:10px 14px;font:600 18px Mukta;line-height:1.25;border:2.5px solid #2c2e2a}
.C .mic{position:relative;margin:-30px auto 0;width:74px;height:74px;border-radius:999px;background:#ffd84a;border:3px solid #2c2e2a;display:grid;place-items:center}
.C .money{display:grid;grid-template-columns:1fr 1fr;gap:12px;padding:14px 16px}
.C .blob{border-radius:28px;padding:14px;border:2.5px solid #2c2e2a}
.C .blob .k{font:600 13px Mukta}.C .blob b{display:block;font:800 30px 'Baloo 2';line-height:1.05}
.C .b1{background:#fff;grid-column:1/3;border-radius:34px 34px 34px 12px}.C .b1 b{font-size:48px}
.C .b2{background:#bfe6ff}.C .b3{background:#ffb8a8}
.C .slip{margin:4px 16px;background:#fff;border:2.5px solid #2c2e2a;border-radius:24px;padding:14px}
.C .slip .tag{display:inline-block;background:#ffd84a;border-radius:999px;padding:2px 10px;font:700 12px 'Baloo 2';border:2px solid #2c2e2a}
.C .slip b{display:block;font:800 36px 'Baloo 2'}.C .act{display:flex;gap:8px;margin-top:8px}
.C .btn{flex:1;height:46px;border-radius:999px;border:2.5px solid #2c2e2a;display:grid;place-items:center;font:700 16px Mukta;background:#fff}.C .btn.p{background:#8ed462}

/* ---------- D: packet label (consumer brand) */
.D{background:#ffd23c}
.D .hd{display:flex;align-items:center;justify-content:space-between;padding:14px 16px}
.D .brand{font:800 34px Mukta;line-height:1;color:#c8102e;letter-spacing:-.02em;text-shadow:2px 2px 0 #fff}
.D .tag2{background:#c8102e;color:#fff;font:700 12px Mukta;padding:3px 10px;border-radius:4px;transform:rotate(-3deg)}
.D .scene{display:flex;align-items:flex-end;gap:6px;padding:0 16px}
.D .face{width:150px;flex:none;color:#1a1a1a}
.D .balloon{background:#fff;border:3px solid #1a1a1a;border-radius:18px;padding:10px 12px;font:700 18px Mukta;line-height:1.2;margin-bottom:60px;position:relative}
.D .balloon:after{content:'';position:absolute;left:-14px;bottom:14px;border:8px solid transparent;border-right:12px solid #1a1a1a}
.D .strip{background:#c8102e;color:#fff;padding:14px 16px;display:flex;justify-content:space-between;align-items:baseline}
.D .strip b{font:800 44px Mukta;line-height:1}
.D .mini{display:grid;grid-template-columns:1fr 1fr 1fr;background:#fff;border-bottom:3px solid #1a1a1a}
.D .mini div{padding:10px 12px;border-right:2px solid #1a1a1a}.D .mini div:last-child{border-right:0}.D .mini b{display:block;font:800 20px Mukta}
.D .mic{margin:14px 16px;height:58px;border-radius:999px;background:#1a1a1a;color:#ffd23c;display:flex;align-items:center;justify-content:center;gap:10px;font:800 19px Mukta}
.D .slip{margin:0 16px;background:#fff;border:3px solid #1a1a1a;border-radius:14px;padding:12px;box-shadow:0 5px 0 #1a1a1a}
.D .slip b{font:800 34px Mukta;color:#c8102e}.D .act{display:flex;gap:8px;margin-top:8px}
.D .btn{flex:1;height:46px;border-radius:999px;border:3px solid #1a1a1a;display:grid;place-items:center;font-weight:800}.D .btn.p{background:#1a1a1a;color:#ffd23c}
.small{font-size:12px;color:inherit;opacity:.75}
</style></head><body>
<h1>Munshi — four directions</h1><p class="intro">Same product, same Munshi, same data (today: ₹500 sales, ₹3,850 udhaar pending). Each shows home + voice + a confirmation slip.</p>
<div class="row">

<div class="opt"><h2>A · कच्चा बिल</h2><p class="d">The carbon bill book. Today is a bill pad with a pink carbon copy beneath; amounts look handwritten in carbon-blue. Familiar to every shop; trust through paper.</p>
<div class="phone A">
 <div class="hd"><b>मेरी दुकान</b><span>BILL NO. 0047 · 30 NOV</span></div>
 <div class="voice"><div class="face">${m('default', 60)}</div><div class="q">नमस्ते! बताइए, आज दुकान में क्या हुआ?</div></div>
 <div class="mic">● दबाकर बोलिए</div>
 <div class="pad"><div class="padhd"><span>आज का बिल</span><span>30/11</span></div>
  <div class="line"><span>नकद बिक्री</span><b class="num">₹0</b></div><div class="line"><span>उधार बिक्री</span><b class="num">₹500</b></div>
  <div class="line"><span>वसूली</span><b class="num">₹0</b></div><div class="line"><span>खर्चा + माल</span><b class="num">₹0</b></div>
  <div class="tot"><span>बाकी उधार</span><b class="num">₹3,850</b></div></div>
 <div class="slip"><div class="no">NO. 0048 · उधार</div><div class="amt num">₹500 — Ramesh</div><div class="small">बाकी ₹0 → ₹500 · नकद नहीं आया</div><div class="act"><div class="btn p">सही है</div><div class="btn">बदलें</div></div></div>
</div></div>

<div class="opt"><h2>B · Boarding pass</h2><p class="d">Today is a dark status board; every entry is a pass with a tear line and its own number. Calm, modern, very clear; one amber reserved for udhaar.</p>
<div class="phone B">
 <div class="hd"><b>मुंशी · मेरी दुकान</b><span class="st">● ONLINE</span></div>
 <div class="board"><div class="k">आज की बिक्री · TODAY</div><div class="big num">₹500</div>
  <div class="grid"><div><span class="k">नकद आया</span><b class="num">₹0</b></div><div><span class="k">वसूली</span><b class="num">₹0</b></div><div class="warn"><span class="k">बाकी उधार</span><b class="num">₹3,850</b></div><div><span class="k">खर्चा</span><b class="num">₹0</b></div></div></div>
 <div class="ask"><div class="face">${m('listening', 50)}</div><div class="t">“Ramesh ne 500 ka samaan udhaar liya”</div><div class="mic">●</div></div>
 <div class="pass"><div class="top"><div><span class="k">CUSTOMER</span><b>Ramesh</b></div><div><span class="k">TYPE</span><b>उधार</b></div><div><span class="k">DATE</span><b>आज</b></div></div><div class="tear"></div>
 <div class="bot"><span class="amt num">₹500</span><span class="code">#0048<br>₹0 → ₹500</span></div><div class="act"><div class="btn p">सही है</div><div class="btn">बदलें</div></div></div>
</div></div>

<div class="opt"><h2>C · Guide map</h2><p class="d">Flat swelling lobes of colour, rounded and friendly. Munshi feels like a character, numbers are big and soft. Most playful; still clear.</p>
<div class="phone C">
 <div class="lobe1"><div class="hd"><b>मेरी दुकान</b><span class="pill">आज · 30 नव</span></div>
  <div class="hero"><div class="face">${m('happy', 90)}</div><div class="speech">आज 1 एंट्री दर्ज हुई। और क्या हुआ?</div></div></div>
 <div class="mic">●</div>
 <div class="money"><div class="blob b1"><span class="k">आज की बिक्री</span><b class="num">₹500</b><span class="small">नकद ₹0 · उधार ₹500</span></div>
  <div class="blob b2"><span class="k">नकद आया</span><b class="num">₹0</b></div><div class="blob b3"><span class="k">बाकी उधार</span><b class="num">₹3,850</b></div></div>
 <div class="slip"><span class="tag">उधार · Ramesh</span><b class="num">₹500</b><div class="small">बाकी ₹0 → ₹500</div><div class="act"><div class="btn p">सही है</div><div class="btn">बदलें</div></div></div>
</div></div>

<div class="opt"><h2>D · Packet label</h2><p class="d">A bold Indian consumer brand: flat yellow, red strip, chunky type, Munshi speaking in a big balloon like a topical ad. Loudest and most memorable.</p>
<div class="phone D">
 <div class="hd"><span class="brand">मुंशी</span><span class="tag2">रोज़ का हिसाब</span></div>
 <div class="scene"><div class="face">${m('speaking', 140, false, '#fff')}</div><div class="balloon">बोलो सेठजी, आज क्या हुआ?</div></div>
 <div class="strip"><span>आज की बिक्री</span><b class="num">₹500</b></div>
 <div class="mini"><div><span class="small">नकद आया</span><b class="num">₹0</b></div><div><span class="small">वसूली</span><b class="num">₹0</b></div><div><span class="small">बाकी उधार</span><b class="num">₹3,850</b></div></div>
 <div class="mic">● दबाकर बोलिए</div>
 <div class="slip"><span class="small">उधार · Ramesh</span><br><b class="num">₹500</b><div class="small">बाकी ₹0 → ₹500 · नकद नहीं आया</div><div class="act"><div class="btn p">सही है</div><div class="btn">बदलें</div></div></div>
</div></div>

</div></body></html>`;
fs.writeFileSync('web/public/options.html', html);
console.log('options written');
