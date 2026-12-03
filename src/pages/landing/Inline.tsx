import { FC, Fragment, ReactNode } from 'react'

/** Renders `code` spans and **bold** runs from plain copy strings. Nothing else is interpreted. */
export const renderInline = (text: string): ReactNode =>
  text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).map((part, index) => {
    if (part.startsWith('`')) return <code key={index}>{part.slice(1, -1)}</code>
    if (part.startsWith('**')) return <strong key={index}>{part.slice(2, -2)}</strong>
    return <Fragment key={index}>{part}</Fragment>
  })

export const Inline: FC<{ text: string }> = ({ text }) => <>{renderInline(text)}</>
