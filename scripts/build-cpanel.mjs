import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const stage = path.join(root, '.cpanel-build', String(Date.now()));
const base = '/ashok-heights';
await fs.mkdir(stage, { recursive: true });
for (const entry of ['app', 'components', 'content', 'lib', 'src', 'public', 'package.json', 'tsconfig.json', 'postcss.config.mjs']) {
  try {
    await fs.cp(path.join(root, entry), path.join(stage, entry), {
      recursive: true,
      filter: (file) => !/\.(php|sql)$/i.test(file) && file !== path.join(root, 'app', 'api'),
    });
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}
await fs.symlink(path.join(root, 'node_modules'), path.join(stage, 'node_modules'), 'junction');
async function rewrite(dir) {
  for (const item of await fs.readdir(dir, { withFileTypes: true })) {
    const file = path.join(dir, item.name);
    if (item.isDirectory()) await rewrite(file);
    else if (/\.(tsx?|json|css)$/.test(item.name)) {
      let text = await fs.readFile(file, 'utf8');
      text = text.replace(/(["'`(])\/(images|brand|brochure)\//g, `$1${base}/$2/`);
      text = text.replace('https://subhambeharbari.com', 'https://subhamgroup.com/ashok-heights');
      if (file.endsWith(path.join('app', 'layout.tsx'))) {
        text = text.replace("canonical: '/'", "canonical: 'https://subhamgroup.com/ashok-heights/'")
          .replace("url: '/'", "url: 'https://subhamgroup.com/ashok-heights/'");
      }
      if (file.endsWith(path.join('thank-you', 'page.tsx'))) text = text.replace("canonical: '/thank-you'", "canonical: 'https://subhamgroup.com/ashok-heights/thank-you'");
      if (file.endsWith(path.join('lead', 'LeadForm.tsx'))) {
        text = text.replace("import { useRouter } from 'next/navigation';", '')
          .replace('  const router = useRouter();', '')
          .replace("router.push('/thank-you');", "window.location.assign('/ashok-heights/thank-you');");
      }
      if (['robots.ts', 'sitemap.ts'].includes(item.name)) text += "\nexport const dynamic = 'force-static';\n";
      await fs.writeFile(file, text);
    }
  }
}
for (const dir of ['app', 'components', 'content', 'lib', 'src']) await rewrite(path.join(stage, dir));
await fs.writeFile(path.join(stage, 'next.config.mjs'), `export default { output: 'export', basePath: '${base}', trailingSlash: true, images: { unoptimized: true }, turbopack: { root: ${JSON.stringify(stage)} } };\n`);
const build = spawnSync(process.execPath, [path.join(root, 'node_modules/next/dist/bin/next'), 'build', '--webpack'], { cwd: stage, stdio: 'inherit' });
if (build.status !== 0) process.exit(build.status || 1);
const release = path.join(root, 'release', 'ashok-heights-' + path.basename(stage));
const web = path.join(release, 'ashok-heights');
await fs.mkdir(release, { recursive: true });
await fs.cp(path.join(stage, 'out'), web, { recursive: true });
await fs.copyFile(path.join(root, 'scripts/cpanel.htaccess'), path.join(web, '.htaccess'));
await fs.writeFile(path.join(release, 'UPLOAD-INSTRUCTIONS.txt'), `Upload the ash pok-heights folder as public_html/ashok-heights (folder name: ashok-heights).\nIf that folder already exists, upload the CONTENTS of the packaged ashok-heights folder into it, including hidden .htaccess.\nDo not upload over public_html itself. No Node.js or npm is needed on cPanel.\n\nHome: https://subhamgroup.com/ashok-heights/\nThank you: https://subhamgroup.com/ashok-heights/thank-you\n\nAll forms use the existing https://subhamgroup.com/api/ashok-height/lead.php endpoint. That existing backend must remain available; this archive does not replace its credentials or database.\nGTM-NS9GJ7VZ is installed in both HTML pages. A successful form redirects with a full page load; thank_you_view fires on the thank-you page, and generate_lead fires only once for a confirmed submission. GTM tags and triggers must be published in that container.\nFor conversion tracking use Custom Event generate_lead, or the thank-you page URL rule, not both for the same conversion.\nRefreshes/direct visits do not repeat generate_lead.\n`.replace('ash pok-heights', 'ashok-heights'));
await fs.writeFile(path.join(root, 'release/latest.json'), JSON.stringify({ release, web, builtAt: new Date().toISOString() }, null, 2));
console.log('CPANEL_RELEASE=' + release);
