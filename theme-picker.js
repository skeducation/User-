/* HIM APP — inline theme chooser for the Free Batches header */
(function(){
  "use strict";
  const themes=[
    ["light","☀️","Light Mode","linear-gradient(135deg,#ffd36b,#ffb84d)"],
    ["dark","🌙","Dark Mode","linear-gradient(135deg,#34466b,#18243e)"],
    ["sandalwood","🌳","Sandalwood","linear-gradient(135deg,#c98a4b,#8f5b2c)"],
    ["forest-emerald","🍃","Forest Emerald","linear-gradient(135deg,#35b97c,#08734f)"],
    ["ocean-deep","🌊","Ocean Deep","linear-gradient(135deg,#168fd0,#075486)"],
    ["sakura-blossom","🌸","Sakura Blossom","linear-gradient(135deg,#f6a0bd,#e76d9d)"],
    ["dracula-midnight","👻","Dracula Midnight","linear-gradient(135deg,#9360d9,#4a2b78)"],
    ["lavender-mist","🪄","Lavender Mist","linear-gradient(135deg,#b49be8,#8e68d0)"],
    ["cyberpunk-neon","⚡","Cyberpunk Neon","linear-gradient(135deg,#d500e8,#28d7ef)"],
    ["neon-glass","✦","Neon Glass","linear-gradient(135deg,#ff8a00,#6f4cff)"],
    ["system","◐","System Default","linear-gradient(135deg,#596273,#202633)"]
  ];
  const css='.him-theme-picker-backdrop{position:fixed;inset:0;z-index:100010;display:grid;place-items:center;padding:18px;background:rgba(5,12,30,.52)}'+
  '.him-theme-picker{width:min(100%,440px);max-height:min(82dvh,680px);overflow:auto;border:1px solid var(--line);border-radius:24px;padding:18px;background:var(--surface);color:var(--text);box-shadow:var(--shadow)}'+
  '.him-theme-picker header{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px}.him-theme-picker header b{display:block;font-size:20px;color:var(--text)}.him-theme-picker header small{display:block;margin-top:3px;color:var(--muted)}.him-theme-picker header button{width:38px;height:38px;border:1px solid var(--line);border-radius:12px;background:var(--surface2);color:var(--text);font-size:26px}'+
  '.him-theme-picker-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.him-theme-option{position:relative;display:flex;align-items:center;gap:10px;min-width:0;padding:9px;border:1.5px solid var(--line);border-radius:16px;background:var(--surface2);color:var(--text);text-align:left}.him-theme-option>span{width:46px;height:46px;flex:0 0 46px;display:grid;place-items:center;border-radius:13px;font-size:23px}.him-theme-option>b{font-size:12px;line-height:1.2}.him-theme-option>i{margin-left:auto;font-style:normal;color:var(--brand1);font-weight:900}.him-theme-option.selected{border-color:var(--brand1);background:color-mix(in srgb,var(--brand1) 12%,var(--surface));box-shadow:0 0 0 2px color-mix(in srgb,var(--brand1) 18%,transparent)}@media(max-width:360px){.him-theme-picker-grid{gap:7px}.him-theme-option{gap:7px;padding:7px}.him-theme-option>span{width:38px;height:38px;flex-basis:38px}}';
  const style=document.createElement("style");style.textContent=css;document.head.appendChild(style);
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
        const cur=localStorage.getItem("him_theme")||"system";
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