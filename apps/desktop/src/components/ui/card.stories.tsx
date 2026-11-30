import type { Meta, StoryObj } from "@storybook/react-vite";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "./card";

const meta = { title: "UI/Card", component: Card } satisfies Meta<typeof Card>;
export default meta;

export const Default: StoryObj<typeof meta> = {
  render: (args) => (
    <Card {...args} aria-labelledby="appearance-title" className="max-w-sm">
      <CardHeader><CardTitle id="appearance-title">外观</CardTitle></CardHeader>
      <CardContent><p className="text-sm">切换主题不会改变工作台布局。</p></CardContent>
      <CardFooter>偏好设置仅保存在本机。</CardFooter>
    </Card>
  ),
};
