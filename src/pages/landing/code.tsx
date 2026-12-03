import { FC, Fragment, ReactNode } from 'react'

export interface CodeLine {
  text: string
  comment?: string
  kind?: 'comment' | 'folder'
}

export type CodeMode = 'plain' | 'json' | 'csv'

const highlightJson = (text: string): ReactNode =>
  text.split(/("[^"]*"(?=:)|\b\d+\b)/g).map((part, index) => {
    if (/^"[^"]*"$/.test(part))
      return (
        <span key={index} className="landing-k">
          {part}
        </span>
      )
    if (/^\d+$/.test(part))
      return (
        <span key={index} className="landing-n">
          {part}
        </span>
      )
    return <Fragment key={index}>{part}</Fragment>
  })

const highlightCsv = (text: string, header: boolean): ReactNode =>
  header ? (
    <span className="landing-f">{text}</span>
  ) : (
    text.split(',').map((field, index) => (
      <Fragment key={index}>
        {index > 0 && ','}
        <span className="landing-n">{field}</span>
      </Fragment>
    ))
  )

const renderLine = (line: CodeLine, mode: CodeMode, index: number): ReactNode => {
  if (line.kind === 'comment') return <span className="landing-c">{line.text}</span>
  if (line.kind === 'folder') return <span className="landing-f">{line.text}</span>
  let body: ReactNode = line.text
  if (mode === 'json') body = highlightJson(line.text)
  if (mode === 'csv') body = highlightCsv(line.text, index === 0)
  return (
    <>
      {body}
      {line.comment && <span className="landing-c">{line.comment}</span>}
    </>
  )
}

/** Lines of a file or terminal listing, with the comment and key colors from the design. */
export const CodeLines: FC<{ lines: readonly CodeLine[]; mode?: CodeMode }> = ({ lines, mode = 'plain' }) => (
  <>
    {lines.map((line, index) => (
      <Fragment key={index}>
        {index > 0 && '\n'}
        {renderLine(line, mode, index)}
      </Fragment>
    ))}
  </>
)

export interface CodePane {
  title: string
  lines: readonly CodeLine[]
  mode?: CodeMode
}

/** A window-styled figure holding one or more titled panes. */
export const CodeFigure: FC<{ label: string; panes: readonly CodePane[] }> = ({ label, panes }) => (
  <figure className="landing-code" aria-label={label}>
    {panes.map(pane => (
      <Fragment key={pane.title}>
        <div className="landing-code-head" aria-hidden="true">
          <i />
          <i />
          <i />
          <span>{pane.title}</span>
        </div>
        <pre>
          <CodeLines lines={pane.lines} mode={pane.mode} />
        </pre>
      </Fragment>
    ))}
  </figure>
)
