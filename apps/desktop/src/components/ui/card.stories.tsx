import type { Meta, StoryObj } from "@storybook/react-vite";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "./card";

const meta = { title: "UI/Card", component: Card } satisfies Meta<typeof Card>;
export default meta;

export const Default: StoryObj<typeof meta> = {
  render: args => (
    <Card {...args} aria-labelledby="appearance-title" className="max-w-sm">
      <CardHeader>
        <CardTitle id="appearance-title">外观</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-sm">切换主题不会改变工作台布局。</p>
      </CardContent>
      <CardFooter>偏好设置仅保存在本机。</CardFooter>
    </Card>
  ),
};

export const Surfaces: StoryObj<typeof meta> = {
  render: () => (
    <div className="grid max-w-3xl gap-4 sm:grid-cols-3">
      <Card surface="recessed" aria-labelledby="surface-recessed">
        <CardHeader>
          <CardTitle id="surface-recessed">L0 Recessed</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-xs text-secondary">底槽与凹陷区，使用精细内衬边。</p>
        </CardContent>
      </Card>
      <Card surface="workplane" aria-labelledby="surface-workplane">
        <CardHeader>
          <CardTitle id="surface-workplane">L1 Workplane</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-xs text-secondary">主工作面，1px 极细边无发虚大阴影。</p>
        </CardContent>
      </Card>
      <Card surface="instrument" aria-labelledby="surface-instrument">
        <CardHeader>
          <CardTitle id="surface-instrument">L2 Instrument</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-xs text-secondary">仪器表面阶跃 + 顶部 1px 镜面微光边。</p>
        </CardContent>
      </Card>
    </div>
  ),
};
