const { readFileSync } = require('node:fs');

// Use the actual production bundle with in-memory demo data.
module.exports = function preview() {
  const html = readFileSync('public/index.html', 'utf8');
  const logo = 'data:image/png;base64,' + readFileSync('public/logo.png').toString('base64');
  const js = readFileSync('public/app.js', 'utf8').replace(/<\/script/gi, '<\\/script');
  return html.replace(
    '<script src="app.js"></script>',
    () => '<script>window.preview=true;window.brand="' + logo + '";' + js + '</script>',
  );
};
