/* HIM APP — inline theme chooser for the Free Batches header */
(function(){
  "use strict";
  const themes=[["theme-pearl-white","🤍","Pearl White","linear-gradient(135deg,#dce8fb,#91addb)"],["theme-silk-ivory","🕊️","Silk Ivory","linear-gradient(135deg,#f0dfbd,#c5a16a)"],["theme-champagne-gold","🥂","Champagne Gold","linear-gradient(135deg,#f5d58d,#b8863b)"],["theme-rose-gold","🌹","Rose Gold","linear-gradient(135deg,#f3c3d0,#b86b83)"],["theme-silver-pearl","🩶","Silver Pearl","linear-gradient(135deg,#f8fbff,#9eafc4)"],["theme-chrome-silver","⚙️","Chrome Silver","linear-gradient(135deg,#edf3fa,#8293a8)"],["theme-obsidian-silk","🖤","Obsidian Silk","linear-gradient(135deg,#dbe6f5,#697a92)"],["theme-midnight-velvet","🌙","Midnight Velvet","linear-gradient(135deg,#a9b9f5,#586cae)"],["theme-royal-sapphire","💎","Royal Sapphire","linear-gradient(135deg,#8ed3ff,#286bb5)"],["theme-electric-indigo","🔹","Electric Indigo","linear-gradient(135deg,#aaa4ff,#5550c8)"],["theme-velvet-violet","🪻","Velvet Violet","linear-gradient(135deg,#e0baff,#9859d0)"],["theme-deep-amethyst","🔮","Deep Amethyst","linear-gradient(135deg,#e1b5ff,#8744c4)"],["theme-emerald-gloss","💚","Emerald Gloss","linear-gradient(135deg,#8affc8,#1ca878)"],["theme-peacock-cyan","🦚","Peacock Cyan","linear-gradient(135deg,#a0f5ff,#16a7ba)"],["theme-abyssal-teal","🌊","Abyssal Teal","linear-gradient(135deg,#9bfff0,#159b97)"],["theme-liquid-gold","✨","Liquid Gold","linear-gradient(135deg,#ffe89a,#bd8618)"],["theme-warm-bronze","🟤","Warm Bronze","linear-gradient(135deg,#efc29b,#a86a3d)"],["theme-ruby-crimson","❤️","Ruby Crimson","linear-gradient(135deg,#ff9bb7,#c02d59)"],["theme-blush-silk","🌸","Blush Silk","linear-gradient(135deg,#ffd1e7,#b66b9b)"],["theme-iridescent-lavender","🌈","Iridescent Lavender","linear-gradient(135deg,#f0d5ff,#9a86ed)"]];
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
        const cur=localStorage.getItem("him_theme")||"theme-pearl-white";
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