import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query';
import { createPinia } from 'pinia';
import { createApp } from 'vue';
import { createVuetify } from 'vuetify';
import { aliases, mdi } from 'vuetify/iconsets/mdi-svg';
import { ru } from 'vuetify/locale';
import 'vuetify/styles';
import App from './App.vue';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

const vuetify = createVuetify({
  icons: { defaultSet: 'mdi', aliases, sets: { mdi } },
  locale: { locale: 'ru', messages: { ru } },
  defaults: {
    VTooltip: {
      contentProps: { style: { fontSize: '0.8125rem', lineHeight: 1.4 } },
    },
  },
  theme: {
    defaultTheme: 'light',
    themes: {
      light: {
        colors: {
          primary: '#1f6feb',
          secondary: '#9c27b0',
          success: '#2e7d32',
          background: '#f3f4f5',
        },
      },
    },
  },
});

createApp(App).use(createPinia()).use(VueQueryPlugin, { queryClient }).use(vuetify).mount('#root');
