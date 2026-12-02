const fs=require('node:fs');
// A UTF-8 BOM is valid at the start of a file, but not inside an inline style.
const readText=file=>fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'');
fs.mkdirSync('dist',{recursive:true});
let html=readText('index.html').replace('<link rel="stylesheet" href="src/style.css">',()=>`<style>${readText('src/style.css')}</style>`);
for(const name of ['engine','records','storage','app'])html=html.replace(`<script src="src/${name}.js"></script>`,()=>`<script>${readText(`src/${name}.js`)}</script>`);
fs.writeFileSync('dist/index.html',html);fs.writeFileSync('dist/HP辩论-离线版.html',html);fs.writeFileSync('dist/.nojekyll','');console.log('已生成 GitHub Pages 和单文件离线版本。');
