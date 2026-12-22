import { DemoControls, NotificationSettings, ProfileForm } from '@/features/settings';
import { Card, PageHeader, Tabs } from '@/shared/ui';

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="設定" description="プロフィール、通知、デモの動作を変更できます。" />
      <Card>
        <Tabs initial="demo">
          <Tabs.List label="設定の種類">
            <Tabs.Tab id="demo">デモ</Tabs.Tab>
            <Tabs.Tab id="profile">プロフィール</Tabs.Tab>
            <Tabs.Tab id="notifications">通知</Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel id="demo">
            <DemoControls />
          </Tabs.Panel>
          <Tabs.Panel id="profile">
            <ProfileForm />
          </Tabs.Panel>
          <Tabs.Panel id="notifications">
            <NotificationSettings />
          </Tabs.Panel>
        </Tabs>
      </Card>
    </>
  );
}
