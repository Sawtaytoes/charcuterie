import type { ReactNode } from "react"
import { useEffect, useState } from "react"

import { Menu } from "../Menu/Menu.tsx"
import { Modal } from "../Modal/Modal.tsx"
import { Popover } from "../Popover/Popover.tsx"
import { ToastRegion } from "../Toast/ToastRegion.tsx"
import { OverlayStackProvider } from "./OverlayStack.tsx"

/**
 * The page shapes `overlayReturnFocus.test.tsx` opens and closes.
 *
 * `.storyHelpers.tsx` rather than `.tsx` because `react/no-multi-comp`
 * is switched off for that suffix, and it is excluded from the
 * package build so none of this ships.
 */

/**
 * A modal opened from a button inside another modal. The outer's
 * first button is not the one that opens the inner, so focus landing
 * on the outer's first button is told apart from focus going back to
 * the inner's opener.
 *
 * The inner's Save closes it from a timer, as a form does once its
 * request has finished. React renders that close later than one from
 * a key or a click.
 */
export const StackedModals = (): ReactNode => {
  const [isOuterVisible, setIsOuterVisible] =
    useState(false)

  const [isInnerVisible, setIsInnerVisible] =
    useState(false)

  const [isOpenerHidden, setIsOpenerHidden] =
    useState(false)

  return (
    <OverlayStackProvider>
      <button
        onClick={() => {
          setIsOuterVisible(true)
        }}
        type="button"
      >
        Open outer
      </button>

      {/* Page content behind the modals, which focus can still be
          moved to from code. */}
      <button type="button">Elsewhere</button>

      {/* A toast above the modals, whose action the user can use
          while they are open. */}
      <ToastRegion
        onDismiss={() => {}}
        toasts={[
          {
            description: (
              <button type="button">Undo</button>
            ),
            duration: 0,
            key: "moved",
            title: "Moved",
          },
        ]}
      />

      <Modal
        aria-label="Outer"
        isVisible={isOuterVisible}
        onClose={() => {
          setIsOuterVisible(false)
        }}
      >
        <button type="button">First in outer</button>

        <button
          onClick={() => {
            setIsInnerVisible(true)
          }}
          style={
            isOpenerHidden
              ? { visibility: "hidden" }
              : undefined
          }
          type="button"
        >
          Open inner
        </button>
      </Modal>

      <Modal
        aria-label="Inner"
        isVisible={isInnerVisible}
        onClose={() => {
          setIsInnerVisible(false)
        }}
      >
        <button type="button">Inside inner</button>

        <button
          onClick={() => {
            setTimeout(() => {
              setIsInnerVisible(false)
            }, 0)
          }}
          type="button"
        >
          Save
        </button>

        <button
          onClick={() => {
            setIsOpenerHidden(true)
          }}
          type="button"
        >
          Hide the opener
        </button>
      </Modal>
    </OverlayStackProvider>
  )
}

/**
 * A list in a modal, whose row's Delete opens a confirm modal on top.
 * Confirm removes the row, and the button that opened the confirm
 * with it. A button on the page, behind both modals, opened the list.
 */
export const StackedConfirmRemovesOpener = ({
  isConfirmFirst = false,
}: {
  /**
   * Renders the confirm before the list. React then removes the row
   * after floating-ui has picked where focus goes, so the button it
   * picked is gone by the time focus is sent.
   */
  isConfirmFirst?: boolean
}): ReactNode => {
  const [isListVisible, setIsListVisible] = useState(false)

  const [hasRow, setHasRow] = useState(true)

  const [isConfirmVisible, setIsConfirmVisible] =
    useState(false)

  const list = (
    <Modal
      aria-label="List"
      isVisible={isListVisible}
      key="list"
      onClose={() => {
        setIsListVisible(false)
      }}
    >
      {hasRow ? (
        <button
          onClick={() => {
            setIsConfirmVisible(true)
          }}
          type="button"
        >
          Delete row
        </button>
      ) : null}

      <button
        onClick={() => {
          setIsListVisible(false)
        }}
        type="button"
      >
        Done
      </button>
    </Modal>
  )

  const confirm = (
    <Modal
      aria-label="Confirm delete"
      isVisible={isConfirmVisible}
      key="confirm"
      onClose={() => {
        setIsConfirmVisible(false)
      }}
    >
      <button
        onClick={() => {
          setHasRow(false)

          setIsConfirmVisible(false)
        }}
        type="button"
      >
        Confirm
      </button>
    </Modal>
  )

  return (
    <OverlayStackProvider>
      <button
        onClick={() => {
          setIsListVisible(true)
        }}
        type="button"
      >
        Open list
      </button>

      {isConfirmFirst ? [confirm, list] : [list, confirm]}
    </OverlayStackProvider>
  )
}

/**
 * Two modals opened by one click, as a page that restores a saved
 * state does. The lower one was never the top, so its focus manager
 * never ran.
 */
export const StackedModalsOpenedTogether =
  (): ReactNode => {
    const [isVisible, setIsVisible] = useState(false)

    const [isUpperVisible, setIsUpperVisible] =
      useState(false)

    return (
      <OverlayStackProvider>
        <button
          onClick={() => {
            setIsVisible(true)

            setIsUpperVisible(true)
          }}
          type="button"
        >
          Open both
        </button>

        <Modal
          aria-label="Lower"
          isVisible={isVisible}
          onClose={() => {
            setIsVisible(false)
          }}
        >
          <button type="button">First in lower</button>
        </Modal>

        <Modal
          aria-label="Upper"
          isVisible={isUpperVisible}
          onClose={() => {
            setIsUpperVisible(false)
          }}
        >
          <button type="button">Inside upper</button>
        </Modal>
      </OverlayStackProvider>
    )
  }

/**
 * Two modals opened together, and a third opened from the second.
 * The third's "Close two" closes it and the second in one update, so
 * the first is the one left. `isUpperFirst` renders the third before
 * the second, so React marks the second as closing after the third
 * has already picked where focus goes.
 */
export const TwoLayersCloseTogether = ({
  isUpperFirst = false,
}: {
  isUpperFirst?: boolean
}): ReactNode => {
  const [isOuterVisible, setIsOuterVisible] =
    useState(false)

  const [isMiddleVisible, setIsMiddleVisible] =
    useState(false)

  const [isUpperVisible, setIsUpperVisible] =
    useState(false)

  const middle = (
    <Modal
      aria-label="Middle"
      isVisible={isMiddleVisible}
      key="middle"
      onClose={() => {
        setIsMiddleVisible(false)
      }}
    >
      <button
        onClick={() => {
          setIsUpperVisible(true)
        }}
        type="button"
      >
        Open upper
      </button>
    </Modal>
  )

  const upper = (
    <Modal
      aria-label="Upper"
      isVisible={isUpperVisible}
      key="upper"
      onClose={() => {
        setIsUpperVisible(false)
      }}
    >
      <button
        onClick={() => {
          setIsMiddleVisible(false)

          setIsUpperVisible(false)
        }}
        type="button"
      >
        Close two
      </button>
    </Modal>
  )

  return (
    <OverlayStackProvider>
      <button
        onClick={() => {
          setIsOuterVisible(true)

          setIsMiddleVisible(true)
        }}
        type="button"
      >
        Open both
      </button>

      <Modal
        aria-label="Outer"
        isVisible={isOuterVisible}
        onClose={() => {
          setIsOuterVisible(false)
        }}
      >
        <button type="button">First in outer</button>
      </Modal>

      {isUpperFirst ? [upper, middle] : [middle, upper]}
    </OverlayStackProvider>
  )
}

/**
 * The last two modals open, and the top one's "Close both" closes
 * them together, so no modal is left. `isUpperFirst` renders the top
 * one first, so React marks the lower one as closing after the top
 * one has picked where focus goes.
 *
 * `isRemoved` makes "Close both" stop rendering both modals instead,
 * from a timer, as a page does when the record they edit is deleted.
 * Neither modal is closed first: both leave the page while open.
 */
export const LastTwoCloseTogether = ({
  isRemoved = false,
  isUpperFirst = false,
}: {
  isRemoved?: boolean
  isUpperFirst?: boolean
}): ReactNode => {
  const [hasModals, setHasModals] = useState(true)

  const [isLowerVisible, setIsLowerVisible] =
    useState(false)

  const [isUpperVisible, setIsUpperVisible] =
    useState(false)

  const lower = (
    <Modal
      aria-label="Lower"
      isVisible={isLowerVisible}
      key="lower"
      onClose={() => {
        setIsLowerVisible(false)
      }}
    >
      <button
        onClick={() => {
          setIsUpperVisible(true)
        }}
        type="button"
      >
        Open upper
      </button>
    </Modal>
  )

  const upper = (
    <Modal
      aria-label="Upper"
      isVisible={isUpperVisible}
      key="upper"
      onClose={() => {
        setIsUpperVisible(false)
      }}
    >
      <button
        onClick={() => {
          if (isRemoved) {
            setTimeout(() => {
              setHasModals(false)
            }, 0)

            return
          }

          setIsLowerVisible(false)

          setIsUpperVisible(false)
        }}
        type="button"
      >
        Close both
      </button>
    </Modal>
  )

  return (
    <OverlayStackProvider>
      <button
        onClick={() => {
          setIsLowerVisible(true)
        }}
        type="button"
      >
        Open lower
      </button>

      {hasModals
        ? isUpperFirst
          ? [upper, lower]
          : [lower, upper]
        : null}
    </OverlayStackProvider>
  )
}

/**
 * A dialog rendered inside another dialog's content, so its portal is
 * inside the outer one's. Its popover's "Close dialog" closes it, and
 * focus is on that popover button as it does.
 */
export const NestedDialogClosedFromPopover =
  (): ReactNode => {
    const [isOuterVisible, setIsOuterVisible] =
      useState(false)

    const [isNestedVisible, setIsNestedVisible] =
      useState(false)

    const [isPopoverVisible, setIsPopoverVisible] =
      useState(false)

    return (
      <OverlayStackProvider>
        <button
          onClick={() => {
            setIsOuterVisible(true)
          }}
          type="button"
        >
          Open outer
        </button>

        <Modal
          aria-label="Outer"
          isVisible={isOuterVisible}
          onClose={() => {
            setIsOuterVisible(false)
          }}
        >
          <button type="button">First in outer</button>

          <button
            onClick={() => {
              setIsNestedVisible(true)
            }}
            type="button"
          >
            Open nested
          </button>

          <Modal
            aria-label="Nested"
            isVisible={isNestedVisible}
            onClose={() => {
              setIsNestedVisible(false)
            }}
          >
            <Popover
              heading="More"
              isVisible={isPopoverVisible}
              onDismiss={() => {
                setIsPopoverVisible(false)
              }}
              trigger={
                <button
                  onClick={() => {
                    setIsPopoverVisible(
                      (isVisible) => !isVisible,
                    )
                  }}
                  type="button"
                >
                  More
                </button>
              }
            >
              <button
                onClick={() => {
                  setIsNestedVisible(false)
                }}
                type="button"
              >
                Close dialog
              </button>
            </Popover>
          </Modal>
        </Modal>
      </OverlayStackProvider>
    )
  }

/**
 * A dialog rendered inside another dialog's content, whose "Close
 * outer" closes only the dialog around it. The nested dialog is on
 * top and holds focus while the outer one leaves.
 */
export const NestedDialogClosesOuter = (): ReactNode => {
  const [isOuterVisible, setIsOuterVisible] =
    useState(false)

  const [isNestedVisible, setIsNestedVisible] =
    useState(false)

  return (
    <OverlayStackProvider>
      <button
        onClick={() => {
          setIsOuterVisible(true)
        }}
        type="button"
      >
        Open outer
      </button>

      <Modal
        aria-label="Outer"
        isVisible={isOuterVisible}
        onClose={() => {
          setIsOuterVisible(false)
        }}
      >
        <button
          onClick={() => {
            setIsNestedVisible(true)
          }}
          type="button"
        >
          Open nested
        </button>

        <Modal
          aria-label="Nested"
          isVisible={isNestedVisible}
          onClose={() => {
            setIsNestedVisible(false)
          }}
        >
          <button type="button">First in nested</button>

          <button
            onClick={() => {
              setIsOuterVisible(false)
            }}
            type="button"
          >
            Close outer
          </button>
        </Modal>
      </Modal>
    </OverlayStackProvider>
  )
}

/**
 * A lone modal whose Save closes it from a timer and moves focus to
 * the "Details" link in a chart on the page, an SVG element, as a page
 * does to show the result of the save.
 */
export const ModalSavesToChart = (): ReactNode => {
  const [isVisible, setIsVisible] = useState(false)

  return (
    <>
      <button
        onClick={() => {
          setIsVisible(true)
        }}
        type="button"
      >
        Edit
      </button>

      <svg aria-label="Chart" height={20} width={80}>
        <title>Chart</title>

        {/* An SVG link, which takes focus and is not an
            `HTMLElement`. */}
        <a href="#chart-details">
          <text x={0} y={15}>
            Details
          </text>
        </a>
      </svg>

      <Modal
        aria-label="Edit"
        isVisible={isVisible}
        onClose={() => {
          setIsVisible(false)
        }}
      >
        <button
          onClick={() => {
            setTimeout(() => {
              document
                .querySelector<SVGAElement>(
                  'svg[aria-label="Chart"] a',
                )
                ?.focus()

              setIsVisible(false)
            }, 0)
          }}
          type="button"
        >
          Save
        </button>
      </Modal>
    </>
  )
}

/**
 * A lone modal that the page stops rendering after it has closed:
 * "Remove the modal" on the page removes it.
 */
export const ModalRemovedAfterClose = (): ReactNode => {
  const [hasModal, setHasModal] = useState(true)

  const [isVisible, setIsVisible] = useState(false)

  return (
    <>
      <button
        onClick={() => {
          setIsVisible(true)
        }}
        type="button"
      >
        Open
      </button>

      <button
        onClick={() => {
          setHasModal(false)
        }}
        type="button"
      >
        Remove the modal
      </button>

      {hasModal ? (
        <Modal
          aria-label="Removed"
          isVisible={isVisible}
          onClose={() => {
            setIsVisible(false)
          }}
        >
          <button
            onClick={() => {
              setIsVisible(false)
            }}
            type="button"
          >
            Close
          </button>
        </Modal>
      ) : null}
    </>
  )
}

/**
 * Two stacked modals that the page replaces with a third in one
 * update: the upper one's Save stops rendering both and renders a
 * "Result" modal in their place. `isUpperFirst` renders the upper one
 * first.
 */
export const StackReplacedByResult = ({
  isUpperFirst = false,
}: {
  isUpperFirst?: boolean
}): ReactNode => {
  const [isSaved, setIsSaved] = useState(false)

  const [isLowerVisible, setIsLowerVisible] =
    useState(false)

  const [isUpperVisible, setIsUpperVisible] =
    useState(false)

  const lower = (
    <Modal
      aria-label="Editor"
      isVisible={isLowerVisible}
      key="lower"
      onClose={() => {
        setIsLowerVisible(false)
      }}
    >
      <button
        onClick={() => {
          setIsUpperVisible(true)
        }}
        type="button"
      >
        Open upper
      </button>
    </Modal>
  )

  const upper = (
    <Modal
      aria-label="Details"
      isVisible={isUpperVisible}
      key="upper"
      onClose={() => {
        setIsUpperVisible(false)
      }}
    >
      <button
        onClick={() => {
          setIsSaved(true)
        }}
        type="button"
      >
        Save
      </button>
    </Modal>
  )

  return (
    <OverlayStackProvider>
      <button
        onClick={() => {
          setIsLowerVisible(true)
        }}
        type="button"
      >
        Open editor
      </button>

      {isSaved ? (
        <Modal
          aria-label="Result"
          isVisible
          onClose={() => {
            setIsSaved(false)
          }}
        >
          <button type="button">Result</button>
        </Modal>
      ) : isUpperFirst ? (
        [upper, lower]
      ) : (
        [lower, upper]
      )}
    </OverlayStackProvider>
  )
}

/**
 * The last two modals close together, and the link that opened the
 * lower one loses its `href` as they do, so it can no longer take
 * focus. "Earlier" is a page button the user focused before.
 * `isUpperFirst` renders the upper one first.
 */
export const LastTwoCloseAndOpenerLeavesTabOrder = ({
  isUpperFirst = false,
}: {
  isUpperFirst?: boolean
}): ReactNode => {
  const [hasHref, setHasHref] = useState(true)

  const [isLowerVisible, setIsLowerVisible] =
    useState(false)

  const [isUpperVisible, setIsUpperVisible] =
    useState(false)

  const lower = (
    <Modal
      aria-label="Lower"
      isVisible={isLowerVisible}
      key="lower"
      onClose={() => {
        setIsLowerVisible(false)
      }}
    >
      <button
        onClick={() => {
          setIsUpperVisible(true)
        }}
        type="button"
      >
        Open upper
      </button>
    </Modal>
  )

  const upper = (
    <Modal
      aria-label="Upper"
      isVisible={isUpperVisible}
      key="upper"
      onClose={() => {
        setIsUpperVisible(false)
      }}
    >
      <button
        onClick={() => {
          setHasHref(false)

          setIsLowerVisible(false)

          setIsUpperVisible(false)
        }}
        type="button"
      >
        Close both
      </button>
    </Modal>
  )

  return (
    <OverlayStackProvider>
      <button type="button">Earlier</button>

      <a
        href={hasHref ? "#edit" : undefined}
        onClick={(event) => {
          event.preventDefault()

          setIsLowerVisible(true)
        }}
      >
        Edit
      </a>

      {isUpperFirst ? [upper, lower] : [lower, upper]}
    </OverlayStackProvider>
  )
}

/**
 * A list in a modal whose only other tab stop is a link in a chart, an
 * SVG element. The row's Delete opens a confirm modal, and Confirm
 * removes the row, and the button that opened the confirm with it.
 */
export const ConfirmRemovesOpenerBesideChart =
  (): ReactNode => {
    const [hasRow, setHasRow] = useState(true)

    const [isListVisible, setIsListVisible] =
      useState(false)

    const [isConfirmVisible, setIsConfirmVisible] =
      useState(false)

    return (
      <OverlayStackProvider>
        <button
          onClick={() => {
            setIsListVisible(true)
          }}
          type="button"
        >
          Open list
        </button>

        <Modal
          aria-label="List"
          isVisible={isListVisible}
          onClose={() => {
            setIsListVisible(false)
          }}
        >
          <svg aria-label="Chart" height={20} width={80}>
            <title>Chart</title>

            <a href="#chart-details">
              <text x={0} y={15}>
                Details
              </text>
            </a>
          </svg>

          {hasRow ? (
            <button
              onClick={() => {
                setIsConfirmVisible(true)
              }}
              type="button"
            >
              Delete row
            </button>
          ) : null}
        </Modal>

        <Modal
          aria-label="Confirm"
          isVisible={isConfirmVisible}
          onClose={() => {
            setIsConfirmVisible(false)
          }}
        >
          <button
            onClick={() => {
              setHasRow(false)

              setIsConfirmVisible(false)
            }}
            type="button"
          >
            Confirm
          </button>
        </Modal>
      </OverlayStackProvider>
    )
  }

/**
 * An editor modal whose Summary field opens a confirm with Ctrl+Enter.
 * The confirm is rendered only while it is open, so Escape removes it
 * from the page rather than closing it.
 */
export const ConfirmFromFieldRemoved = (): ReactNode => {
  const [isEditorVisible, setIsEditorVisible] =
    useState(false)

  const [isConfirmShown, setIsConfirmShown] =
    useState(false)

  return (
    <OverlayStackProvider>
      <button
        onClick={() => {
          setIsEditorVisible(true)
        }}
        type="button"
      >
        Open editor
      </button>

      <Modal
        aria-label="Editor"
        isVisible={isEditorVisible}
        onClose={() => {
          setIsEditorVisible(false)
        }}
      >
        <button type="button">Help</button>

        <input
          aria-label="Summary"
          onKeyDown={(event) => {
            if (event.ctrlKey && event.key === "Enter") {
              setIsConfirmShown(true)
            }
          }}
          type="text"
        />
      </Modal>

      {isConfirmShown ? (
        <Modal
          aria-label="Confirm"
          isVisible
          onClose={() => {
            setIsConfirmShown(false)
          }}
        >
          <button type="button">Discard</button>
        </Modal>
      ) : null}
    </OverlayStackProvider>
  )
}

/**
 * A modal that another part of the app keeps open but hidden, with
 * `display: none`, beside a modal the page removes while it is open.
 * Neither is on a stack.
 */
export const ModalRemovedBesideHiddenModal =
  (): ReactNode => {
    const [hasModal, setHasModal] = useState(true)

    const [isVisible, setIsVisible] = useState(false)

    return (
      <>
        <button
          onClick={() => {
            setIsVisible(true)
          }}
          type="button"
        >
          Open
        </button>

        <Modal
          aria-label="Hidden"
          className="hidden"
          isVisible
          onClose={() => {}}
        >
          <button type="button">Inside hidden</button>
        </Modal>

        {hasModal ? (
          <Modal
            aria-label="Removable"
            isVisible={isVisible}
            onClose={() => {
              setIsVisible(false)
            }}
          >
            <button
              onClick={() => {
                setHasModal(false)
              }}
              type="button"
            >
              Remove
            </button>
          </Modal>
        ) : null}
      </>
    )
  }

/**
 * A chart modal whose "Details" link, an SVG element, opens a details
 * modal over it: the link goes to `#details`, and the page opens the
 * modal for that address, as hash routing does. Closing the modal
 * clears the address. "Chart help" is the chart modal's first button.
 */
export const DetailsFromChartLink = (): ReactNode => {
  const [isChartVisible, setIsChartVisible] =
    useState(false)

  const [isDetailsVisible, setIsDetailsVisible] =
    useState(false)

  useEffect(() => {
    const openForAddress = () => {
      if (window.location.hash === "#details") {
        setIsDetailsVisible(true)
      }
    }

    window.addEventListener("hashchange", openForAddress)

    return () => {
      window.removeEventListener(
        "hashchange",
        openForAddress,
      )
    }
  }, [])

  return (
    <OverlayStackProvider>
      <button
        onClick={() => {
          setIsChartVisible(true)
        }}
        type="button"
      >
        Open chart
      </button>

      <Modal
        aria-label="Chart"
        isVisible={isChartVisible}
        onClose={() => {
          setIsChartVisible(false)
        }}
      >
        <button type="button">Chart help</button>

        <svg aria-label="Plot" height={20} width={80}>
          <title>Plot</title>

          <a href="#details">
            <text x={0} y={15}>
              Details
            </text>
          </a>
        </svg>
      </Modal>

      <Modal
        aria-label="Details"
        isVisible={isDetailsVisible}
        onClose={() => {
          window.history.replaceState(
            null,
            "",
            window.location.pathname +
              window.location.search,
          )

          setIsDetailsVisible(false)
        }}
      >
        <button type="button">Inside details</button>
      </Modal>
    </OverlayStackProvider>
  )
}

/**
 * Two modals open together with no `OverlayStackProvider`, as an app
 * that never stacks on purpose renders them: a list whose "Rename"
 * opens an editor. The editor's Cancel closes it.
 *
 * `isNested` renders the editor inside the list's content rather than
 * beside it. `isRemoved` renders the editor only while it is open, so
 * Cancel removes it from the page rather than closing it.
 * `hasToastOpener` adds a toast whose "Edit from toast" also opens
 * the editor. `hasProvider` puts both modals on a stack after all.
 * `hasChartLink` adds a link in a chart, an SVG element, to the list.
 */
export const UnstackedModals = ({
  hasChartLink = false,
  hasProvider = false,
  hasToastOpener = false,
  isNested = false,
  isRemoved = false,
}: {
  hasChartLink?: boolean
  hasProvider?: boolean
  hasToastOpener?: boolean
  isNested?: boolean
  isRemoved?: boolean
}): ReactNode => {
  const [isListVisible, setIsListVisible] = useState(false)

  const [isEditorVisible, setIsEditorVisible] =
    useState(false)

  const editor =
    isRemoved && !isEditorVisible ? null : (
      <Modal
        aria-label="Editor"
        isVisible={isEditorVisible}
        onClose={() => {
          setIsEditorVisible(false)
        }}
      >
        <button
          onClick={() => {
            setIsEditorVisible(false)
          }}
          type="button"
        >
          Cancel
        </button>
      </Modal>
    )

  const content = (
    <>
      <button
        onClick={() => {
          setIsListVisible(true)
        }}
        type="button"
      >
        Open list
      </button>

      {hasToastOpener ? (
        <ToastRegion
          onDismiss={() => {}}
          toasts={[
            {
              description: (
                <button
                  onClick={() => {
                    setIsEditorVisible(true)
                  }}
                  type="button"
                >
                  Edit from toast
                </button>
              ),
              duration: 0,
              key: "draft",
              title: "Draft saved",
            },
          ]}
        />
      ) : null}

      <Modal
        aria-label="List"
        isVisible={isListVisible}
        onClose={() => {
          setIsListVisible(false)
        }}
      >
        <button type="button">First in list</button>

        <button
          onClick={() => {
            setIsEditorVisible(true)
          }}
          type="button"
        >
          Rename
        </button>

        {hasChartLink ? (
          <svg
            aria-label="List chart"
            height={20}
            width={80}
          >
            <title>List chart</title>

            <a href="#list-chart">
              <text x={0} y={15}>
                Chart
              </text>
            </a>
          </svg>
        ) : null}

        {isNested ? editor : null}
      </Modal>

      {isNested ? null : editor}
    </>
  )

  return hasProvider ? (
    <OverlayStackProvider>{content}</OverlayStackProvider>
  ) : (
    content
  )
}

/**
 * A modal opened from a button in a popover that is open inside
 * another modal. The popover is portalled, so its button is outside
 * the outer modal's panel in the page, though the outer modal owns it.
 */
export const PopoverOpenerInModal = (): ReactNode => {
  const [isOuterVisible, setIsOuterVisible] =
    useState(false)

  const [isPopoverVisible, setIsPopoverVisible] =
    useState(false)

  const [isInnerVisible, setIsInnerVisible] =
    useState(false)

  return (
    <OverlayStackProvider>
      <button
        onClick={() => {
          setIsOuterVisible(true)
        }}
        type="button"
      >
        Open outer
      </button>

      <Modal
        aria-label="Outer"
        isVisible={isOuterVisible}
        onClose={() => {
          setIsOuterVisible(false)
        }}
      >
        <Popover
          heading="Options"
          isVisible={isPopoverVisible}
          onDismiss={() => {
            setIsPopoverVisible(false)
          }}
          trigger={
            <button
              onClick={() => {
                setIsPopoverVisible(
                  (isVisible) => !isVisible,
                )
              }}
              type="button"
            >
              Options
            </button>
          }
        >
          <button
            onClick={() => {
              setIsInnerVisible(true)
            }}
            type="button"
          >
            Open inner from popover
          </button>
        </Popover>
      </Modal>

      <Modal
        aria-label="Inner"
        isVisible={isInnerVisible}
        onClose={() => {
          setIsInnerVisible(false)
        }}
      >
        <button type="button">Inside inner</button>
      </Modal>
    </OverlayStackProvider>
  )
}

/**
 * Three modals deep. The third opens while nothing has focus, and
 * closes the second while it is on top. When the third closes, the
 * first is the one left.
 */
export const ThreeStackedModals = (): ReactNode => {
  const [isFirstVisible, setIsFirstVisible] =
    useState(false)

  const [isSecondVisible, setIsSecondVisible] =
    useState(false)

  const [isThirdVisible, setIsThirdVisible] =
    useState(false)

  return (
    <OverlayStackProvider>
      <button
        onClick={() => {
          setIsFirstVisible(true)
        }}
        type="button"
      >
        Open first
      </button>

      <Modal
        aria-label="First"
        isVisible={isFirstVisible}
        onClose={() => {
          setIsFirstVisible(false)
        }}
      >
        <button type="button">First in first</button>

        <button
          onClick={() => {
            setIsSecondVisible(true)
          }}
          type="button"
        >
          Open second
        </button>
      </Modal>

      <Modal
        aria-label="Second"
        isVisible={isSecondVisible}
        onClose={() => {
          setIsSecondVisible(false)
        }}
      >
        <button
          onClick={(event) => {
            event.currentTarget.blur()

            setIsThirdVisible(true)
          }}
          type="button"
        >
          Open third with nothing focused
        </button>
      </Modal>

      <Modal
        aria-label="Third"
        isVisible={isThirdVisible}
        onClose={() => {
          setIsThirdVisible(false)
        }}
      >
        <button
          onClick={() => {
            setIsSecondVisible(false)
          }}
          type="button"
        >
          Close the second
        </button>
      </Modal>
    </OverlayStackProvider>
  )
}

export const MenuThenModal = (): ReactNode => {
  const [isMenuVisible, setIsMenuVisible] = useState(false)

  const [isModalVisible, setIsModalVisible] =
    useState(false)

  return (
    <>
      <Menu
        isVisible={isMenuVisible}
        items={[
          {
            key: "rename",
            label: "Rename",
            onSelect: () => {
              setIsModalVisible(true)
            },
          },
        ]}
        onDismiss={() => {
          setIsMenuVisible(false)
        }}
        trigger={
          <button
            onClick={() => {
              setIsMenuVisible((isVisible) => !isVisible)
            }}
            type="button"
          >
            Actions
          </button>
        }
      />

      <Modal
        aria-label="Rename"
        isVisible={isModalVisible}
        onClose={() => {
          setIsModalVisible(false)
        }}
      >
        <button type="button">Inside rename</button>
      </Modal>
    </>
  )
}

export const SwappedModals = (): ReactNode => {
  const [isFirstVisible, setIsFirstVisible] =
    useState(false)

  const [isSecondVisible, setIsSecondVisible] =
    useState(false)

  return (
    <OverlayStackProvider>
      <button
        onClick={() => {
          setIsFirstVisible(true)
        }}
        type="button"
      >
        Open first
      </button>

      <Modal
        aria-label="First"
        isVisible={isFirstVisible}
        onClose={() => {
          setIsFirstVisible(false)
        }}
      >
        <button
          onClick={() => {
            setIsFirstVisible(false)

            setIsSecondVisible(true)
          }}
          type="button"
        >
          Next
        </button>
      </Modal>

      <Modal
        aria-label="Second"
        isVisible={isSecondVisible}
        onClose={() => {
          setIsSecondVisible(false)
        }}
      >
        <button type="button">Inside second</button>
      </Modal>
    </OverlayStackProvider>
  )
}

/**
 * A modal that opens on its own, with nothing focused, as a timeout
 * warning does. A field the user focused earlier sits beside it.
 */
export const ModalWithoutOpener = (): ReactNode => {
  const [isVisible, setIsVisible] = useState(false)

  return (
    <>
      <input aria-label="Search" type="search" />

      <button
        onClick={() => {
          setIsVisible(true)
        }}
        type="button"
      >
        Open from a timer
      </button>

      <Modal
        aria-label="Timer"
        isVisible={isVisible}
        onClose={() => {
          setIsVisible(false)
        }}
      >
        <button type="button">Inside timer</button>
      </Modal>
    </>
  )
}

/**
 * A row whose Delete button opens a confirm modal, and whose Confirm
 * removes the row, and the button with it. A search field the user
 * typed in earlier sits above.
 */
export const DeleteRowWithConfirm = (): ReactNode => {
  const [hasRow, setHasRow] = useState(true)

  const [isConfirmVisible, setIsConfirmVisible] =
    useState(false)

  return (
    <>
      <input aria-label="Filter" type="search" />

      <button type="button">Sort</button>

      {hasRow ? (
        <button
          onClick={() => {
            setIsConfirmVisible(true)
          }}
          type="button"
        >
          Delete row
        </button>
      ) : null}

      <Modal
        aria-label="Confirm"
        isVisible={isConfirmVisible}
        onClose={() => {
          setIsConfirmVisible(false)
        }}
      >
        <button
          onClick={() => {
            setHasRow(false)

            setIsConfirmVisible(false)
          }}
          type="button"
        >
          Confirm
        </button>
      </Modal>
    </>
  )
}
