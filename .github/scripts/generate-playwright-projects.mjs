import { existsSync, readFileSync, writeFileSync } from 'fs';
import { join, basename, resolve } from 'path';
import { fileURLToPath } from 'url';
import { execSync } from 'child_process';

const VENDOR_DIR = 'vendor/newfold-labs';

/**
 * Module suites that must run after every other module, in this order.
 *
 * Playwright runs projects in array order (CI uses one worker), so the order is
 * the order modules share one WordPress install. These suites change site state
 * for whatever runs after them:
 * - wp-module-coming-soon: 02-coming-soon-woo installs and activates WooCommerce
 *   and deliberately never removes it. Any later suite then runs on a "store"
 *   site, e.g. wp-module-next-steps replaces its non-custom test fixture plan with
 *   the Store plan (PlanRepository::get_current_plan()).
 * - wp-module-ecommerce: not-ecommerce uninstalls WooCommerce, so it goes last.
 */
const RUN_LAST_MODULES = ['wp-module-coming-soon', 'wp-module-ecommerce'];

/**
 * Deterministic module order: alphabetical, with RUN_LAST_MODULES at the end.
 * Without this the order came from `find`, i.e. filesystem directory order, which
 * differs between CI runs and made cross-suite state leaks appear at random.
 *
 * @param {{ name: string }} a
 * @param {{ name: string }} b
 * @returns {number}
 */
function compareModules(a, b) {
  const rank = (name) => {
    const index = RUN_LAST_MODULES.indexOf(name);
    return index === -1 ? -1 : index;
  };
  return rank(a.name) - rank(b.name) || a.name.localeCompare(b.name);
}

function getLocalModules() {
  const localModules = [];
  try {
    if (existsSync('composer.local.json')) {
      const composerLocal = JSON.parse(readFileSync('composer.local.json', 'utf8'));
      if (composerLocal.repositories) {
        for (const repo of composerLocal.repositories) {
          if (repo.type === 'path' && repo.url && repo.url.includes('modules/')) {
            const moduleName = repo.url.split('/').pop();
            const resolvedPath = resolve(repo.url);
            // Correct path resolution if needed, based on the project's root
            const correctedPath = resolvedPath.replace('/wordpress/modules/', '/modules/');
            const playwrightDir = join(correctedPath, 'tests', 'playwright');
            if (existsSync(playwrightDir)) {
              localModules.push({ name: moduleName, path: correctedPath });
            }
          }
        }
      }
    }
  } catch (error) {
    console.warn('Could not read composer.local.json:', error.message);
  }
  return localModules;
}

function getVendorModules() {
  const vendorModules = [];
  try {
    const result = execSync(`find ${VENDOR_DIR} -maxdepth 2 -type d -name "wp-module-*"`, {
      encoding: 'utf-8',
      stdio: 'pipe'
    });
    if (result.trim()) {
      const modulePaths = result.trim().split('\n');
      modulePaths.forEach(modulePath => {
        const moduleName = basename(modulePath);
        const playwrightDir = join(modulePath, 'tests', 'playwright');
        if (existsSync(playwrightDir)) {
          vendorModules.push({ name: moduleName, path: modulePath });
        }
      });
    }
  } catch (error) {
    // No vendor directories found, continue
  }
  return vendorModules;
}

function generateProjects() {
  console.log('🔍 Playwright Projects Discovery:');
  const projects = [
    {
      name: 'newfold-labs/wp-plugin-web',
      testDir: './tests/playwright/specs',
      testMatch: '**/*.spec.js',
    }
  ];

  const localModules = getLocalModules();
  const vendorModules = getVendorModules();
  const discoveredModules = new Map();

  // Add local modules first (they take precedence)
  localModules.forEach(module => {
    if (!discoveredModules.has(module.name)) {
      discoveredModules.set(module.name, {
        name: `newfold-labs/${module.name}-local`,
        testDir: module.path,
        testMatch: 'tests/playwright/**/*.spec.{js,mjs}',
      });
    }
  });

  // Add vendor modules if no local version exists
  vendorModules.forEach(module => {
    if (!discoveredModules.has(module.name)) {
      discoveredModules.set(module.name, {
        name: `newfold-labs/${module.name}`,
        testDir: `./${module.path}/tests/playwright/specs`,
        testMatch: '*.spec.{js,mjs}',
      });
    }
  });

  // Local and vendor modules share one ordering (see compareModules).
  [...discoveredModules.keys()]
    .map(name => ({ name }))
    .sort(compareModules)
    .forEach(({ name }) => projects.push(discoveredModules.get(name)));

  console.log(`📁 Found ${projects.length} project(s):`);
  projects.forEach(p => {
    const type = p.name.startsWith('plugin') ? 'PLUGIN' : (p.name.startsWith('local') ? 'LOCAL' : 'VENDOR');
    console.log(`  - ${p.name} (${type}): ${p.testDir}`);
  });

  return projects;
}

function writeProjectsFile() {
  const projects = generateProjects();
  const projectsFile = 'tests/playwright/playwright-projects.json';
  
  console.log(`\n📝 Writing projects to ${projectsFile}...`);
  writeFileSync(projectsFile, JSON.stringify(projects, null, 2));
  console.log(`✅ Projects written to ${projectsFile}`);
  
  return projects;
}

// If this script is run directly, generate and write the projects file
// ES module equivalent of require.main === module
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  writeProjectsFile();
}

export { 
  generateProjects, 
  writeProjectsFile,
  getLocalModules,
  getVendorModules
};