// Assina o app do Mac com assinatura local ("ad-hoc").
// Sem isso, Macs com chip Apple (M1 a M4) recusam abrir o programa.
// Não substitui o certificado da Apple: o Mac ainda pede para liberar na primeira vez.
const { execFileSync } = require('child_process');
const path = require('path');
exports.default = async function (ctx) {
  if (ctx.electronPlatformName !== 'darwin') return;
  const app = path.join(ctx.appOutDir, `${ctx.packager.appInfo.productFilename}.app`);
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
  execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' });
};
