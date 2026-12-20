import type enAuth from "@/i18n/en/auth";

export default {
  'login': 'Đăng nhập',
  'logging_in': 'Đang đăng nhập...',
  'login_failed': 'Đăng nhập thất bại',
  'username': 'Tên đăng nhập',
  'password': 'Mật khẩu',
  'login_subtitle': 'Đăng nhập bằng tài khoản của bạn',
  'first_login_help': 'Dùng tài khoản và mật khẩu đã đặt khi cài đặt. Nếu cần trợ giúp, hãy liên hệ quản trị viên.',
} satisfies Record<keyof typeof enAuth, string>;
