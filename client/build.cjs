const webpack = require('webpack'),
  fs = require('fs'),
  path = require('path');
const output = path.resolve(__dirname, '../public');
webpack(
  {
    mode: 'production',
    context: __dirname,
    entry: './src/main.jsx',
    output: { path: output, filename: 'app.js' },
    devtool: false,
    module: {
      rules: [
        {
          test: /\.jsx$/,
          loader: require.resolve('babel-loader'),
          options: { presets: [require.resolve('@babel/preset-react')] },
        },
      ],
    },
    resolve: { extensions: ['.jsx', '.js', '.json'] },
    optimization: {
      minimizer: [new (require('terser-webpack-plugin'))({ parallel: false, extractComments: false })],
    },
  },
  (err, stats) => {
    if (err || stats.hasErrors()) {
      console.error(err || stats.toString({ all: false, errors: true }));
      process.exitCode = 1;
      return;
    }
    const read = (name) => fs.readFileSync(path.join(output, name), 'utf8');
    const html =
      '<!doctype html><html lang="en"><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content"><title>MyChat</title><style>' +
      read('theme.css') +
      '</style><div id="root"></div><script src="app.js"></script></html>';
    const canonical = `<script>if(location.hostname==='localhost'&&['3000','3002'].includes(location.port)){location.replace('http://localhost:3001/'+(new URLSearchParams(location.search).get('signin')==='browser'?'?signin=browser':''))}</script>`;
    fs.writeFileSync(path.join(output, 'index.html'), html.replace('<title>', canonical + '<title>'));
    const logo =
      'data:image/png;base64,' + fs.readFileSync(path.join(output, 'logo.png')).toString('base64');
    fs.writeFileSync(
      path.join(output, '../preview.html'),
      html.replace(
        '<script src="app.js">',
        () =>
          '<script>window.preview=true;window.brand="' +
          logo +
          '";' +
          read('app.js').replace(/<\/script/gi, '<\\/script'),
      ),
    );
    console.log('Built browser client and standalone preview');
  },
);
