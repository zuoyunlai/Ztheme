import {
  Menubar,
  MenubarCheckboxItem,
  MenubarContent,
  MenubarItem,
  MenubarLabel,
  MenubarMenu,
  MenubarRadioGroup,
  MenubarRadioItem,
  MenubarSeparator,
  MenubarShortcut,
  MenubarSub,
  MenubarSubContent,
  MenubarSubTrigger,
  MenubarTrigger,
} from "@/components/ui/menubar";

export function Menu() {
  return (
    <Menubar className="rounded-none border-b-[length:var(--border-width)] border-none px-2 lg:px-4">
      <MenubarMenu>
        <MenubarTrigger className="font-bold">音乐</MenubarTrigger>
        <MenubarContent>
          <MenubarItem>关于音乐</MenubarItem>
          <MenubarSeparator />
          <MenubarItem>
            偏好设置… <MenubarShortcut>⌘,</MenubarShortcut>
          </MenubarItem>
          <MenubarSeparator />
          <MenubarItem>
            隐藏音乐… <MenubarShortcut>⌘H</MenubarShortcut>
          </MenubarItem>
          <MenubarItem>
            隐藏其他… <MenubarShortcut>⇧⌘H</MenubarShortcut>
          </MenubarItem>
          <MenubarShortcut />
          <MenubarItem>
            退出音乐 <MenubarShortcut>⌘Q</MenubarShortcut>
          </MenubarItem>
        </MenubarContent>
      </MenubarMenu>
      <MenubarMenu>
        <MenubarTrigger className="relative">文件</MenubarTrigger>
        <MenubarContent>
          <MenubarSub>
            <MenubarSubTrigger>新建</MenubarSubTrigger>
            <MenubarSubContent className="w-[230px]">
              <MenubarItem>
                播放列表 <MenubarShortcut>⌘N</MenubarShortcut>
              </MenubarItem>
              <MenubarItem disabled>
                从所选内容创建播放列表 <MenubarShortcut>⇧⌘N</MenubarShortcut>
              </MenubarItem>
              <MenubarItem>
                智能播放列表… <MenubarShortcut>⌥⌘N</MenubarShortcut>
              </MenubarItem>
              <MenubarItem>播放列表文件夹</MenubarItem>
              <MenubarItem disabled>天才播放列表</MenubarItem>
            </MenubarSubContent>
          </MenubarSub>
          <MenubarItem>
            打开流媒体 URL… <MenubarShortcut>⌘U</MenubarShortcut>
          </MenubarItem>
          <MenubarItem>
            关闭窗口 <MenubarShortcut>⌘W</MenubarShortcut>
          </MenubarItem>
          <MenubarSeparator />
          <MenubarSub>
            <MenubarSubTrigger>资料库</MenubarSubTrigger>
            <MenubarSubContent>
              <MenubarItem>更新云端资料库</MenubarItem>
              <MenubarItem>更新 Genius</MenubarItem>
              <MenubarSeparator />
              <MenubarItem>整理资料库…</MenubarItem>
              <MenubarItem>导出资料库…</MenubarItem>
              <MenubarSeparator />
              <MenubarItem>导入播放列表…</MenubarItem>
              <MenubarItem disabled>导出播放列表…</MenubarItem>
              <MenubarItem>显示重复项目</MenubarItem>
              <MenubarSeparator />
              <MenubarItem>获取专辑封面</MenubarItem>
              <MenubarItem disabled>获取曲目名称</MenubarItem>
            </MenubarSubContent>
          </MenubarSub>
          <MenubarItem>
            导入… <MenubarShortcut>⌘O</MenubarShortcut>
          </MenubarItem>
          <MenubarItem disabled>将播放列表刻录到光盘…</MenubarItem>
          <MenubarSeparator />
          <MenubarItem>
            在访达中显示 <MenubarShortcut>⇧⌘R</MenubarShortcut>{" "}
          </MenubarItem>
          <MenubarItem>转换</MenubarItem>
          <MenubarSeparator />
          <MenubarItem>页面设置…</MenubarItem>
          <MenubarItem disabled>
            打印… <MenubarShortcut>⌘P</MenubarShortcut>
          </MenubarItem>
        </MenubarContent>
      </MenubarMenu>
      <MenubarMenu>
        <MenubarTrigger>编辑</MenubarTrigger>
        <MenubarContent>
          <MenubarItem disabled>
            撤销 <MenubarShortcut>⌘Z</MenubarShortcut>
          </MenubarItem>
          <MenubarItem disabled>
            重做 <MenubarShortcut>⇧⌘Z</MenubarShortcut>
          </MenubarItem>
          <MenubarSeparator />
          <MenubarItem disabled>
            剪切 <MenubarShortcut>⌘X</MenubarShortcut>
          </MenubarItem>
          <MenubarItem disabled>
            拷贝 <MenubarShortcut>⌘C</MenubarShortcut>
          </MenubarItem>
          <MenubarItem disabled>
            粘贴 <MenubarShortcut>⌘V</MenubarShortcut>
          </MenubarItem>
          <MenubarSeparator />
          <MenubarItem>
            全选 <MenubarShortcut>⌘A</MenubarShortcut>
          </MenubarItem>
          <MenubarItem disabled>
            取消全选 <MenubarShortcut>⇧⌘A</MenubarShortcut>
          </MenubarItem>
          <MenubarSeparator />
          <MenubarItem>
            Smart Dictation...{" "}
            <MenubarShortcut>
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                className="h-4 w-4"
                viewBox="0 0 24 24"
              >
                <path d="m12 8-9.04 9.06a2.82 2.82 0 1 0 3.98 3.98L16 12" />
                <circle cx="17" cy="7" r="5" />
              </svg>
            </MenubarShortcut>
          </MenubarItem>
          <MenubarItem>
            Emoji & Symbols{" "}
            <MenubarShortcut>
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                className="h-4 w-4"
                viewBox="0 0 24 24"
              >
                <circle cx="12" cy="12" r="10" />
                <path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
              </svg>
            </MenubarShortcut>
          </MenubarItem>
        </MenubarContent>
      </MenubarMenu>
      <MenubarMenu>
        <MenubarTrigger>显示</MenubarTrigger>
        <MenubarContent>
          <MenubarCheckboxItem>显示播放队列</MenubarCheckboxItem>
          <MenubarCheckboxItem checked>显示歌词</MenubarCheckboxItem>
          <MenubarSeparator />
          <MenubarItem inset disabled>
            显示状态栏
          </MenubarItem>
          <MenubarSeparator />
          <MenubarItem inset>隐藏侧栏</MenubarItem>
          <MenubarItem disabled inset>
            进入全屏
          </MenubarItem>
        </MenubarContent>
      </MenubarMenu>
      <MenubarMenu>
        <MenubarTrigger className="hidden md:block">账户</MenubarTrigger>
        <MenubarContent forceMount>
          <MenubarLabel inset>切换账户</MenubarLabel>
          <MenubarSeparator />
          <MenubarRadioGroup value="benoit">
            <MenubarRadioItem value="andy">陈晨</MenubarRadioItem>
            <MenubarRadioItem value="benoit">博远</MenubarRadioItem>
            <MenubarRadioItem value="Luis">陆毅</MenubarRadioItem>
          </MenubarRadioGroup>
          <MenubarSeparator />
          <MenubarItem inset>管理家庭…</MenubarItem>
          <MenubarSeparator />
          <MenubarItem inset>添加账户…</MenubarItem>
        </MenubarContent>
      </MenubarMenu>
    </Menubar>
  );
}
