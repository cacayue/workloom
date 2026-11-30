import type { Meta, StoryObj } from "@storybook/react-vite";
import { useArgs } from "storybook/preview-api";
import { Button } from "./button";
import { Dialog } from "./dialog";

const meta = {
  title: "UI/Dialog",
  component: Dialog,
  argTypes: { size: { control: "inline-radio", options: ["sm", "md", "lg"] } },
  args: { size: "sm", open: false, title: "放弃更改？", description: "未保存的更改将丢失。" },
  render: function DialogExample(args) {
    const [, updateArgs] = useArgs();
    const setOpen = (open: boolean) => updateArgs({ open });
    return (
      <>
        <Button variant="outline" onClick={() => setOpen(true)}>放弃更改</Button>
        <Dialog {...args} onOpenChange={setOpen}>
          <Button variant="ink" onClick={() => setOpen(false)}>继续编辑</Button>
        </Dialog>
      </>
    );
  },
} satisfies Meta<typeof Dialog>;
export default meta;
type Story = StoryObj<typeof Dialog>;

export const Default: Story = {};
export const Open: Story = { args: { open: true } };
export const Medium: Story = { args: { open: true, size: "md" } };
export const Large: Story = { args: { open: true, size: "lg" } };
