import type { ReactNode } from "react"
import { useState } from "react"

import { Menu } from "../Menu/Menu.tsx"
import { Modal } from "../Modal/Modal.tsx"
import { Popover } from "../Popover/Popover.tsx"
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

      {/* Stands in for a toast's action: a control outside the
          modals that the user can move focus to while they are open. */}
      <button type="button">Elsewhere</button>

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
