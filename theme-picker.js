/* HIM APP — inline theme chooser for the Free Batches header */
(function(){
  "use strict";
  const themes=[["theme-silky-white","🤍","Silky White","linear-gradient(135deg,#ffffff,#eaf2ff,#b9d3f4)"],["theme-velvet-ruby","💎","Velvet Ruby","linear-gradient(135deg,#5B1735,#E83E75,#FFD0DC,#A51E50)"],["theme-crystal-emerald","💚","Crystal Emerald","linear-gradient(135deg,#07513B,#00A878,#B7F7D7,#08734F)"],["theme-diamond-ocean","🌊","Diamond Ocean","linear-gradient(135deg,#172D70,#3979E8,#C5E1FF,#2450A8)"],["theme-liquid-gold","👑","Liquid Gold","linear-gradient(135deg,#74410B,#D99B27,#FFF0A6,#A66B12)"],["theme-amethyst-shine","🔮","Amethyst Shine","linear-gradient(135deg,#49216D,#9B59D0,#E6C9FF,#7137A7)"],["theme-sunset-copper","🔥","Sunset Copper","linear-gradient(135deg,#9A351E,#F47742,#FFE0A6,#C44A26)"],["theme-turquoise-crystal","🩵","Turquoise Crystal","linear-gradient(135deg,#07515B,#16B9C5,#C2FFFF,#087F91)"],["theme-rose-champagne","🌹","Rose Champagne","linear-gradient(135deg,#812C51,#E65B91,#FFD2E8,#B83B72)"],["theme-golden-olive","🌿","Golden Olive","linear-gradient(135deg,#555B18,#B2BD36,#F7FFB0,#78852A)"],["theme-arctic-crystal","🧊","Arctic Crystal","linear-gradient(135deg,#31536B,#7BB6D9,#E2F7FF,#5086AD)"],["theme-fire-opal","🍊","Fire Opal","linear-gradient(135deg,#732B18,#DC5737,#FFC5A2,#A83A25)"],["theme-orchid-pearl","🌺","Orchid Pearl","linear-gradient(135deg,#4B245B,#AD6AC5,#F2D8FF,#80449A)"],["theme-aquamarine","💠","Aquamarine","linear-gradient(135deg,#14514C,#4BAF9B,#D0FFF0,#23796C)"],["theme-royal-champagne","🥂","Royal Champagne","linear-gradient(135deg,#76511C,#D5A64A,#FFF0C0,#A87A2D)"],["theme-silver-aurora","✨","Silver Aurora","linear-gradient(135deg,#303A53,#9CAFC9,#FFFFFF,#647A9B)"]];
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
        const cur=localStorage.getItem("him_theme")||"theme-velvet-ruby";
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