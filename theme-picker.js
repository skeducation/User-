/* HIM APP — inline theme chooser for the Free Batches header */
(function(){
  "use strict";
  const themes=[["theme-imperial-ruby","💎","Imperial Ruby","linear-gradient(135deg,#3b0b1c,#ff315f,#ff7892)"],["theme-sovereign-crimson","👑","Sovereign Crimson","linear-gradient(135deg,#420e19,#f12f4b,#ff687c)"],["theme-royal-garnet","✨","Royal Garnet","linear-gradient(135deg,#42112a,#d93668,#ff6f9c)"],["theme-velvet-scarlet","🔱","Velvet Scarlet","linear-gradient(135deg,#431511,#ff4b3e,#ff8b72)"],["theme-majestic-carmine","🌟","Majestic Carmine","linear-gradient(135deg,#45112b,#e83d78,#ff77a7)"],["theme-imperial-emerald","💎","Imperial Emerald","linear-gradient(135deg,#0d3c2a,#18e09a,#63ffc2)"],["theme-sovereign-jade","👑","Sovereign Jade","linear-gradient(135deg,#104037,#24d6a0,#70f5ce)"],["theme-liquid-malachite","✨","Liquid Malachite","linear-gradient(135deg,#164323,#39e68a,#8affb1)"],["theme-crown-viridian","🔱","Crown Viridian","linear-gradient(135deg,#104036,#22c58b,#67f0bd)"],["theme-regal-peacock","🌟","Regal Peacock","linear-gradient(135deg,#10414a,#19d6c4,#7cfff0)"],["theme-royal-sapphire","💎","Royal Sapphire","linear-gradient(135deg,#122a50,#399bff,#8bc5ff)"],["theme-imperial-cobalt","👑","Imperial Cobalt","linear-gradient(135deg,#12234d,#397dff,#86aaff)"],["theme-sovereign-indigo","✨","Sovereign Indigo","linear-gradient(135deg,#211b55,#7770ff,#b0aaff)"],["theme-celestial-lapis","🔱","Celestial Lapis","linear-gradient(135deg,#12324c,#3d9eea,#91d3ff)"],["theme-midnight-azure","🌟","Midnight Azure","linear-gradient(135deg,#0e3851,#39b9ff,#8cdeff)"],["theme-imperial-gold","💎","Imperial Gold","linear-gradient(135deg,#44300d,#ffd15c,#fff0a6)"],["theme-liquid-platinum","👑","Liquid Platinum","linear-gradient(135deg,#273649,#d9e6f5,#ffffff)"],["theme-sovereign-champagne","✨","Sovereign Champagne","linear-gradient(135deg,#43311f,#f3c982,#fff0c8)"],["theme-molten-bronze","🔱","Molten Bronze","linear-gradient(135deg,#432512,#e39a5a,#ffc28a)"],["theme-crown-amethyst","🌟","Crown Amethyst","linear-gradient(135deg,#35194f,#b77aff,#e0b8ff)"]];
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