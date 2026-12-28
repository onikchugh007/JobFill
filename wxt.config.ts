import { defineConfig } from 'wxt';

// See https://wxt.dev/api/reference/wxt/interfaces/inlineconfig.html
export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'JobFill — Job Application Autofill',
    short_name: 'JobFill',
    description: 'Autofill job application forms from your saved profile. Review and confirm every field — you stay in control.',
    version: '0.4.0',
    minimum_chrome_version: '116',
    permissions: ['storage', 'sidePanel', 'scripting', 'activeTab'],
    optional_host_permissions: ['http://*/*', 'https://*/*'],
    icons: {
      16: 'icon/16.png',
      32: 'icon/32.png',
      48: 'icon/48.png',
      96: 'icon/96.png',
      128: 'icon/128.png',
    },
    action: {
      default_title: 'Open JobFill',
    },
  },
});
