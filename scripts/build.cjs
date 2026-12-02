const fs=require('node:fs');
fs.mkdirSync('dist',{recursive:true});
let html=fs.readFileSync('index.html','utf8').replace('<link rel="stylesheet" href="src/style.css">',()=>`<style>${fs.readFileSync('src/style.css','utf8')}</style>`);
for(const name of ['engine','app'])html=html.replace(`<script src="src/${name}.js"></script>`,()=>`<script>${fs.readFileSync(`src/${name}.js`,'utf8')}</script>`);
fs.writeFileSync('dist/index.html',html);fs.writeFileSync('dist/HP辩论-离线版.html',html);fs.writeFileSync('dist/.nojekyll','');console.log('已生成 GitHub Pages 和单文件离线版本。');
