import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CheckCircle,
  Circle,
  CircleOff,
  HelpCircle,
  Timer,
} from "lucide-react"

export const labels = [
  {
    value: "bug",
    label: "缺陷",
  },
  {
    value: "feature",
    label: "功能",
  },
  {
    value: "documentation",
    label: "文档",
  },
]

export const statuses = [
  {
    value: "backlog",
    label: "待办池",
    icon: HelpCircle,
  },
  {
    value: "todo",
    label: "待办",
    icon: Circle,
  },
  {
    value: "in progress",
    label: "进行中",
    icon: Timer,
  },
  {
    value: "done",
    label: "已完成",
    icon: CheckCircle,
  },
  {
    value: "canceled",
    label: "已取消",
    icon: CircleOff,
  },
]

export const priorities = [
  {
    label: "低",
    value: "low",
    icon: ArrowDown,
  },
  {
    label: "中",
    value: "medium",
    icon: ArrowRight,
  },
  {
    label: "高",
    value: "high",
    icon: ArrowUp,
  },
]
