/**
 * 原生界面开关状态服务
 *
 * 状态来源：Obsidian 设置 `.obsidian/app.json` 的 `mobileNativeInterface`，
 * 运行时优先读取 `app.vault.getConfig("mobileNativeInterface")`，兼容旧版时回退到
 * `app.vault.config.mobileNativeInterface`。不再使用 body 上的
 * `has-native-chrome` / `has-sidebar-web-view` 判断开关。
 *
 * 该设置是 vault 级配置，桌面端同库也会读到 true；因此以主文档判定是否为手机布局，
 * 仅在手机原生界面生效时给所有可达文档挂门控类（含侧栏 WebView），桌面端继续走原壁纸层。
 * 设置切换通常需要重启 App 才能生效；这里做低频轮询，仅在配置或设备布局变化时刷新。
 */

import type { App } from "obsidian";
import { BaseService } from "../base-service";

const CONFIG_KEY = "mobileNativeInterface";
const NATIVE_INTERFACE_CLASS = "style-tweaker-native-interface";
const POLL_INTERVAL_MS = 1000;

type VaultConfigAccess = {
    getConfig?: (key: string) => unknown;
    config?: Record<string, unknown>;
};

/** 读取 Obsidian 原生界面开关；配置不可用时按关闭处理。 */
function isNativeInterfaceEnabled(app: App): boolean {
    const vault = app.vault as unknown as VaultConfigAccess;
    let raw: unknown;
    if (typeof vault.getConfig === "function") {
        raw = vault.getConfig.call(vault, CONFIG_KEY);
    }
    if (raw === undefined) {
        raw = vault.config?.[CONFIG_KEY];
    }
    return raw === true;
}

/**
 * 原生界面只在手机布局生效（Android 12+ 手机 / iPhone；平板布局会自动关闭）。
 * 设备形态以主文档为准：侧栏 WebView 的 body 未必带 is-mobile/is-phone，
 * 若逐文档判断会漏掉侧栏，导致侧栏仍用旧的全屏伪元素壁纸并产生滑动残留。
 */
function isNativeInterfaceActive(app: App): boolean {
    if (!isNativeInterfaceEnabled(app)) return false;
    const body = window.document?.body;
    if (!body) return false;
    return body.classList.contains("is-mobile") && body.classList.contains("is-phone");
}

export class NativeInterfaceStateService extends BaseService {
    private lastSignature = "";

    /** 配置值 + 主文档手机布局状态的签名；只在真正变化时刷新，避免每秒全量改 DOM。 */
    private currentSignature(): string {
        return isNativeInterfaceActive(this.app) ? "1" : "0";
    }

    protected registerExtraListeners(): (() => void) | void {
        this.lastSignature = this.currentSignature();
        const intervalId = window.setInterval(() => {
            const signature = this.currentSignature();
            if (signature !== this.lastSignature) {
                this.lastSignature = signature;
                this.apply();
            }
        }, POLL_INTERVAL_MS);
        this.plugin.registerInterval(intervalId);
        return () => window.clearInterval(intervalId);
    }

    protected applyToDocument(doc: Document): void {
        doc.body?.classList.toggle(NATIVE_INTERFACE_CLASS, isNativeInterfaceActive(this.app));
    }

    protected clearDocument(doc: Document): void {
        doc.body?.classList.remove(NATIVE_INTERFACE_CLASS);
    }
}
