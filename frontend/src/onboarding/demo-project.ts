




export const DEMO_PROJECT_NAME = "onboarding_demo";

// 路由参数大小写不敏感比较：wouter 编译路由时带 `i` 标志（见 APP_PROJECT_WORKSPACE_PATTERN），
// `/APP/Projects/ONBOARDING_DEMO` 等大小写变体同样会命中工作台路由，若仅用 === 比较则无法
// 识别成演示项目，转而被当成真实项目名向后端请求一个实际不存在的项目。
export function isDemoProject(name: string | null | undefined): boolean {
  return name?.toLowerCase() === DEMO_PROJECT_NAME;
}
