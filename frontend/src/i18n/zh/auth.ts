import type enAuth from '../en/auth';

export default {
  'login': '登录',
  'logging_in': '登录中…',
  'login_failed': '登录失败',
  'username': '用户名',
  'password': '密码',
  'login_subtitle': '使用账号登录',
  'first_login_help': '请使用部署时设置的账号与密码。如忘记密码，请联系工作台管理员。',
} satisfies Record<keyof typeof enAuth, string>;
