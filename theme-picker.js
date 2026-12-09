/* HIM APP — inline theme chooser for the Free Batches header */
(function(){
  "use strict";
  const themes=[["theme-silky-white","🤍","Silky White","linear-gradient(135deg,#ffffff,#eaf2ff,#b9d3f4)"],["theme-night-mode","🌙","Night Mode","linear-gradient(135deg,#080d18,#17263c,#18c7d8)"],["theme-imperial-ruby","💎","Imperial Ruby","linear-gradient(135deg,#3a071b,#d4144d,#ff789c)"],["theme-coral-flame","🔥","Coral Flame","linear-gradient(135deg,#5a160b,#ff5b36,#ffb04d)"],["theme-rose-quartz","🌸","Rose Quartz","linear-gradient(135deg,#4b1638,#ed70b0,#ffc0dc)"],["theme-tangerine-glow","🍊","Tangerine Glow","linear-gradient(135deg,#552300,#ff8500,#ffd166)"],["theme-imperial-emerald","💚","Imperial Emerald","linear-gradient(135deg,#063b28,#08a66a,#75f0b6)"],["theme-lime-voltage","⚡","Lime Voltage","linear-gradient(135deg,#233900,#a6df00,#edff76)"],["theme-jade-lagoon","🪷","Jade Lagoon","linear-gradient(135deg,#073d38,#00a99a,#7af0dc)"],["theme-regal-peacock","🦚","Regal Peacock","linear-gradient(135deg,#06334b,#00a9c7,#77f4ed)"],["theme-royal-sapphire","💠","Royal Sapphire","linear-gradient(135deg,#071c52,#2478ef,#8bc5ff)"],["theme-electric-indigo","🔷","Electric Indigo","linear-gradient(135deg,#17104b,#5146e8,#a6a0ff)"],["theme-crown-amethyst","🔮","Crown Amethyst","linear-gradient(135deg,#30104d,#9638d5,#e0b8ff)"],["theme-royal-plum","🍇","Royal Plum","linear-gradient(135deg,#3d092c,#a51b72,#f08acb)"],["theme-imperial-gold","👑","Imperial Gold","linear-gradient(135deg,#473000,#d99b16,#ffe68a)"],["theme-molten-bronze","🟤","Molten Bronze","linear-gradient(135deg,#43210e,#b9682e,#f3b27d)"],["theme-silver-chrome","⚙️","Silver Chrome","linear-gradient(135deg,#29313d,#9eacbd,#f4f7fb)"],["theme-arctic-ice","🧊","Arctic Ice","linear-gradient(135deg,#073344,#38bde7,#d0f7ff)"],["theme-copper-sunset","🌅","Copper Sunset","linear-gradient(135deg,#421c1a,#bd5941,#f2a078)"],["theme-saffron-glow","🌞","Saffron Glow","linear-gradient(135deg,#4b2600,#e6a000,#fff0a3)"]];
  const css='.him-theme-picker-backdrop{position:fixed;inset:0;z-index:100010;display:grid;place-items:center;padding:18px;background:rgba(5,12,30,.52)}'+
  '.him-theme-picker{width:min(100%,440px);max-height:min(82dvh,680px);overflow:auto;border:1px solid var(--line);border-radius:24px;padding:18px;background:var(--surface);color:var(--text);box-shadow:var(--shadow)}'+
  '.him-theme-picker header{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px}.him-theme-picker header b{display:block;font-size:20px;color:var(--text)}.him-theme-picker header small{display:block;margin-top:3px;color:var(--muted)}.him-theme-picker header button{width:38px;height:38px;border:1px solid var(--line);border-radius:12px;background:var(--surface2);color:var(--text);font-size:26px}'+
  '.him-theme-picker-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.him-theme-option{position:relative;display:flex;align-items:center;gap:10px;min-width:0;padding:9px;border:1.5px solid var(--line);border-radius:16px;background:var(--surface2);color:var(--text);text-align:left}.him-theme-option>span{width:46px;height:46px;flex:0 0 46px;display:grid;place-items:center;border-radius:13px;font-size:23px}.him-theme-option>b{font-size:12px;line-height:1.2}.him-theme-option>i{margin-left:auto;font-style:normal;color:var(--brand1);font-weight:900}.him-theme-option.selected{border-color:var(--brand1);background:color-mix(in srgb,var(--brand1) 12%,var(--surface));box-shadow:0 0 0 2px color-mix(in srgb,var(--brand1) 18%,transparent)}@media(max-width:360px){.him-theme-picker-grid{gap:7px}.him-theme-option{gap:7px;padding:7px}.him-theme-option>span{width:38px;height:38px;flex-basis:38px}}';
  const style=document.createElement("style");style.textContent=css+'.him-theme-picker{background:linear-gradient(145deg,color-mix(in srgb,var(--surface) 90%,var(--brand1) 10%),var(--surface))!important;border-color:color-mix(in srgb,var(--brand1) 42%,var(--line))!important;box-shadow:0 18px 55px rgba(0,0,0,.42),0 0 26px color-mix(in srgb,var(--brand1) 17%,transparent)!important}.him-theme-option{background:linear-gradient(145deg,var(--surface2),var(--surface))!important;border-color:color-mix(in srgb,var(--brand1) 22%,var(--line))!important}.him-theme-option.selected{box-shadow:0 0 0 2px color-mix(in srgb,var(--brand1) 20%,transparent),0 0 18px color-mix(in srgb,var(--brand1) 20%,transparent)!important}';document.head.appendChild(style);
  function init(){
    const btn=document.getElementById("himThemePickerBtn");if(!btn)return;
    let modal=null;
    function close(){if(modal){modal.remove();modal=null}}
    function open(){
      if(modal)return;
      modal=document.createElement("div");modal.className="him-theme-picker-backdrop";
      modal.innerHTML='<section class="him-theme-picker" role="dialog" aria-modal="true" aria-label="Select theme"><header><div><b>Choose Theme</b><small>HIM APP appearance</small></div><button type="button" aria-label="Close">×</button></header><div class="him-theme-picker-grid"></div></section>';
      const grid=modal.querySelector(".him-theme-picker-grid");
      function render(){
        const cur=localStorage.getItem("him_theme")||"theme-imperial-ruby";
        grid.innerHTML=themes.map(t=>'<button type="button" class="him-theme-option '+(cur===t[0]?"selected":"")+'" data-theme-choice="'+t[0]+'"><span style="background:'+t[3]+'">'+t[1]+'</span><b>'+t[2]+'</b><i>'+(cur===t[0]?"✓":"")+'</i></button>').join("");
      }
      render();
      grid.addEventListener("click",function(e){const choice=e.target.closest("[data-theme-choice]");if(!choice)return;if(typeof window.setTheme==="function")window.setTheme(choice.dataset.themeChoice);render();});
      modal.querySelector("header button").addEventListener("click",close);
      modal.addEventListener("click",function(e){if(e.target===modal)close()});
      document.addEventListener("keydown",function esc(e){if(e.key==="Escape"){close();document.removeEventListener("keydown",esc)}});
      document.body.appendChild(modal);
    }
    btn.addEventListener("click",function(e){e.preventDefault();e.stopImmediatePropagation();open()},true);
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();