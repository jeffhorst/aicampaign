"""Run locally. Avoid network access, persistent identifiers and files."""
import platform,shutil,subprocess,sys,os,json
def read(*cmd):
    try:return subprocess.check_output(cmd,timeout=6,stderr=subprocess.DEVNULL,text=True).strip()
    except (OSError,subprocess.SubprocessError,UnicodeError):return 'unknown'
report=dict(os=platform.system(),release=platform.release(),cpu=platform.processor() or platform.machine(),logicalCores=os.cpu_count(),python=sys.version.split()[0],node=read('node','--version'),freeGiB=shutil.disk_usage('.').free//2**30,ramGiB='unknown',gpu='unknown')
if os.name=='nt':
    def ps(cmd):return read('powershell.exe','-NoProfile','-NonInteractive','-Command',cmd)
    report['ramGiB']=ps('[math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory/1GB,1)')
    report['gpu']=ps('(Get-CimInstance Win32_VideoController).Name')
elif sys.platform.startswith('linux'):
    report['ramGiB']=round(os.sysconf('SC_PHYS_PAGES')*os.sysconf('SC_PAGE_SIZE')/2**30,1)
elif sys.platform=='darwin':
    x=read('sysctl','-n','hw.memsize')
    if x.isdigit():report['ramGiB']=round(int(x)/2**30,1)
report['nvidiaNameAndMiB']=read('nvidia-smi','--query-gpu=name,memory.total','--format=csv,noheader')
print(json.dumps(report,indent=2))
