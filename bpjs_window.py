import psutil
import win32gui
import win32process
import win32con
import win32api
import pyautogui
import time


# =====================================================
# DISABLE MINIMIZE BUTTON
# =====================================================
def disable_minimize(hwnd):

    style = win32gui.GetWindowLong(hwnd, win32con.GWL_STYLE)

    # Hilangkan tombol Minimize
    style &= ~win32con.WS_MINIMIZEBOX

    win32gui.SetWindowLong(hwnd, win32con.GWL_STYLE, style)

    # Refresh title bar
    win32gui.SetWindowPos(
        hwnd,
        None,
        0,
        0,
        0,
        0,
        win32con.SWP_NOMOVE
        | win32con.SWP_NOSIZE
        | win32con.SWP_NOZORDER
        | win32con.SWP_FRAMECHANGED
    )

    print("Tombol Minimize dinonaktifkan.")


def activate_process(process_name):
    """
    Mengaktifkan window aplikasi berdasarkan nama process.
    """

    target_pid = None

    # =====================================================
    # Cari PID
    # =====================================================
    for proc in psutil.process_iter(["pid", "name"]):

        try:

            if (
                proc.info["name"]
                and proc.info["name"].lower() == process_name.lower()
            ):

                target_pid = proc.info["pid"]

                print(f"Process ditemukan : {proc.info['name']} (PID={target_pid})")

                break

        except Exception:
            continue

    if target_pid is None:

        print("Process tidak ditemukan.")

        return False

    hwnd_target = None

    # =====================================================
    # Cari Window Utama
    # =====================================================
    def enum_windows(hwnd, extra):

        nonlocal hwnd_target

        if not win32gui.IsWindowVisible(hwnd):
            return

        _, pid = win32process.GetWindowThreadProcessId(hwnd)

        if pid != target_pid:
            return
        
        title = win32gui.GetWindowText(hwnd)
        
        print("--------------------------------")
        print("HWND    :", hwnd)
        print("TITLE   :", repr(title))
        print("VISIBLE :", win32gui.IsWindowVisible(hwnd))
        print("ICONIC  :", win32gui.IsIconic(hwnd))
        
        left, top, right, bottom = win32gui.GetWindowRect(hwnd)
        
        print("SIZE    :", right-left, "x", bottom-top)

        title = win32gui.GetWindowText(hwnd)

        left, top, right, bottom = win32gui.GetWindowRect(hwnd)

        width = right - left
        height = bottom - top

        print("--------------------------------")
        print(f"HWND   : {hwnd}")
        print(f"TITLE  : '{title}'")
        print(f"SIZE   : {width} x {height}")

        if width > 300 and height > 200:

            hwnd_target = hwnd

    win32gui.EnumWindows(enum_windows, None)

    if hwnd_target is None:

        print("Window utama tidak ditemukan.")

        return False

    print("--------------------------------")
    print(f"Window utama dipilih : {hwnd_target}")
    disable_minimize(hwnd_target)

    # =====================================================
    # Restore jika minimize
    # =====================================================
    
    if win32gui.IsIconic(hwnd_target):
        print("Window sedang minimize, melakukan restore...")
        win32gui.ShowWindow(hwnd_target, win32con.SW_RESTORE)
        time.sleep(0.3)
    else:
        print("Window sudah terbuka.")
    # Tunggu window benar-benar selesai di-restore
    time.sleep(0.3)

    # =====================================================
    # Paksa ke depan
    # =====================================================
    win32gui.SetWindowPos(
        hwnd_target,
        win32con.HWND_TOPMOST,
        0,
        0,
        0,
        0,
        win32con.SWP_NOMOVE
        | win32con.SWP_NOSIZE
    )

    win32gui.SetWindowPos(
        hwnd_target,
        win32con.HWND_NOTOPMOST,
        0,
        0,
        0,
        0,
        win32con.SWP_SHOWWINDOW
        | win32con.SWP_NOMOVE
        | win32con.SWP_NOSIZE
    )

    try:

        win32gui.SetForegroundWindow(hwnd_target)

    except Exception as e:

        print("SetForegroundWindow gagal :", e)

    try:

        win32gui.BringWindowToTop(hwnd_target)
        win32gui.SetActiveWindow(hwnd_target)
        win32gui.SetFocus(hwnd_target)

    except Exception as e:

        print("BringWindowToTop gagal :", e)

    print("Window berhasil diaktifkan.")

    return True

def isi_nik(nomor_identitas):

    # Tunggu Frista benar-benar aktif
    time.sleep(0.5)

    # Klik textbox NIK
    pyautogui.click(1402, 444)

    time.sleep(0.2)

    # Hapus isi jika ada
    pyautogui.hotkey("ctrl", "a")
    pyautogui.press("backspace")

    # Ketik NIK
    pyautogui.write(nomor_identitas, interval=0.02)

    print("NIK berhasil diketik.")


def isi_nik_fingerprint(nomor_identitas):

    print("================================")
    print("ISI NIK FINGERPRINT")
    print("NIK :", nomor_identitas)
    print("================================")

    # Tunggu aplikasi Fingerprint benar-benar aktif
    time.sleep(0.6)

    # Pastikan pilihan Nomor Induk Kependudukan aktif
    pyautogui.click(958, 345)

    # Tunggu UI berpindah ke mode NIK
    time.sleep(0.5)

    # Klik textbox input NIK
    pyautogui.click(928, 415)

    # Tunggu textbox mendapatkan fokus
    time.sleep(0.3)

    # Bersihkan isi lama
    pyautogui.hotkey("ctrl", "a")
    time.sleep(0.1)

    pyautogui.press("backspace")
    time.sleep(0.1)

    # Ketik NIK
    pyautogui.write(str(nomor_identitas), interval=0.03)

    print("NIK Fingerprint berhasil diketik.")