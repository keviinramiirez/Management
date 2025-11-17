import { useState, FormEvent } from 'react';
import { useRouter } from 'next/navigation'
import { useDispatch, useSelector } from 'react-redux';
import { setLoading, setError, setScanResults } from '@/store/slices/scannerSlice'
import { Alert, Box, Button, Card, CardContent, CircularProgress, TextField, Typography } from '@mui/material'
import ScannerIcon from '@mui/icons-material/Scanner'

const API_URL = '/api'

interface TabPanelProps {
    children?: React.ReactNode
    index: number
    value: number
}

function TabPanel(props: TabPanelProps) {
    const { children, value, index, ...other } = props
    return (
        <div role="tabpanel" hidden={value !== index} {...other}>
            {value === index && <Box sx={{ pt: 3 }}>{children}</Box>}
        </div>
    )
}

const ScanLocalCard = ({ tabValue }: {
    tabValue: number
}) => {
    const router = useRouter()
    const dispatch = useDispatch()
    const { isLoading, error } = useSelector((state: any) => state.scanner)
    const [directoryPath, setDirectoryPath] = useState('')

    const handleLocalScan = async (e: FormEvent) => {
        e.preventDefault()
        try {
            dispatch(setLoading(true))
            dispatch(setError(null))

            const response = await fetch(`${API_URL}/local/scan`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ directoryPath }),
            })

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({ error: 'Failed to scan directory' }))
                throw new Error(errorData.error || 'Failed to scan directory')
            }

            const result = await response.json()
            dispatch(setScanResults(result))
            router.push('/results')
        } catch (err) {
            dispatch(setError(err instanceof Error ? err.message : 'Failed to scan directory'))
        } finally {
            dispatch(setLoading(false))
        }
    }

    return (
        <>
            <Card>
                <CardContent>
                    <TabPanel value={tabValue} index={0}>
                        <Box>
                            <Typography variant="h6" sx={{ mb: 1 }}>
                                Scan Local Directory
                            </Typography>
                            <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
                                Enter the path to the directory you want to scan
                            </Typography>
                            <form onSubmit={handleLocalScan}>
                                <TextField
                                    fullWidth
                                    label="Directory Path"
                                    placeholder="C:\Users\Username\Documents or /home/user/documents"
                                    value={directoryPath}
                                    onChange={(e) => setDirectoryPath(e.target.value)}
                                    required
                                    sx={{ mb: 3 }}
                                />
                                <Button
                                    type="submit"
                                    variant="contained"
                                    fullWidth
                                    disabled={isLoading}
                                    startIcon={isLoading ? <CircularProgress size={20} /> : <ScannerIcon />}
                                >
                                    {isLoading ? 'Scanning...' : 'Scan Directory'}
                                </Button>
                            </form>
                        </Box>
                    </TabPanel>

                    <TabPanel value={tabValue} index={1}>
                        <Box>
                            <Typography variant="h6" sx={{ mb: 1 }}>
                                Scan Google Drive
                            </Typography>
                            <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
                                Authenticate with Google Drive to scan your files
                            </Typography>
                            <Alert severity="info" sx={{ mb: 2 }}>
                                Google Drive integration requires the scanning server to be running.
                                This feature will be implemented in a future update.
                            </Alert>
                            <Button variant="contained" fullWidth disabled>
                                Authenticate with Google Drive
                            </Button>
                        </Box>
                    </TabPanel>

                    <TabPanel value={tabValue} index={2}>
                        <Box>
                            <Typography variant="h6" sx={{ mb: 1 }}>
                                Scan SharePoint
                            </Typography>
                            <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
                                Enter your SharePoint credentials to authenticate
                            </Typography>
                            <Alert severity="info" sx={{ mb: 2 }}>
                                SharePoint integration requires the scanning server to be running.
                                This feature will be implemented in a future update.
                            </Alert>
                            <Button variant="contained" fullWidth disabled>
                                Authenticate and Scan SharePoint
                            </Button>
                        </Box>
                    </TabPanel>
                </CardContent>
            </Card>
        </>
    )
}

export default ScanLocalCard;
