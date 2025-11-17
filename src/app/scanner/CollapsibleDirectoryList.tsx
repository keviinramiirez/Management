import { useState, useEffect } from 'react';
import { formatBytes } from '@/utils/formatters';
import { getDirectoryFromNeo4j, getNeo4jNodes } from '@/services/neo4jApi';
import { countFiles } from '@/utils/treeHelpers';
import {
    Box,
    Card,
    CardContent,
    Typography,
    IconButton,
    Collapse,
    List,
    ListItem,
    ListItemIcon,
    ListItemText,
    Divider,
    Stack,
    CircularProgress,
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import FolderOpenIcon from '@mui/icons-material/FolderOpen';
import InsertDriveFileIcon from '@mui/icons-material/InsertDriveFile';
import StorageIcon from '@mui/icons-material/Storage';
import { DirectoryResponse, FileStructure } from '@/types/neo4j';

const CollapsibleDirectoryList = () => {
    const [directoryNodes, setDirectoryNodes] = useState<FileStructure[]>([]);
    const [open, setOpen] = useState<Record<string, boolean>>({});
    const [totalFiles, setTotalFiles] = useState<number>(0);
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);

    const toggle = (id: string) =>
        setOpen((prev) => ({
            ...prev,
            [id]: !prev[id],
        }));



    useEffect(() => {
        const fetchNeoDirectoryStructures = async () => {
            setIsLoading(true);    // start loading
            setError(null);        // reset previous errors
            try {
                const neo4jNodes = await getNeo4jNodes();
                const allNodes = neo4jNodes.nodes;
                const machineId: string | null = localStorage.getItem('machineId');
                const fetchedDirectoryNodes: FileStructure[] = [] // array of ROOT dirs (each with children)
                for (let node of allNodes) {
                    const isDirectory = node.relativePath === '.' //|| node.type === 'directory'
                    if (isDirectory) {
                        if (!machineId) {
                            console.error("Machine ID missing — cannot fetch directory.");
                            return;
                        }
                        const dirNode: DirectoryResponse = await getDirectoryFromNeo4j(machineId, node.fullPath);
                        if (dirNode.found && dirNode.structure) {
                            fetchedDirectoryNodes.push(dirNode.structure);
                        }
                    }
                }
                // if (fetchedDirectoryNodes.length > 0)
                setDirectoryNodes(fetchedDirectoryNodes)
            } catch (err) {
                console.error("Error fetching directory structures:", err);
                setError("Failed to load Neo4J directory structures.");
            } finally {
                setIsLoading(false);  // always stop loading
            }
        }
        fetchNeoDirectoryStructures()
        setIsLoading(true)
    }, [])

    useEffect(() => {
        const total = (directoryNodes || []).reduce((sum, root) =>
            sum + countFiles(root), 0
        );
        setTotalFiles(total);
    }, [directoryNodes]);


    const NodeItem = ({ node, level = 0 }: { node: FileStructure, level?: number }) => {
        const isDirectory = node.type === 'directory';
        const isOpen = !!open[node.id];
        const Icon = isDirectory ? FolderOpenIcon : InsertDriveFileIcon;
        const bytes = node.size;

        return (
            <>
                <ListItem
                    sx={{
                        pl: 2 + level * 2,
                    }}
                    secondaryAction={
                        isDirectory && (
                            <IconButton
                                edge="end"
                                size="small"
                                onClick={() => toggle(node.id)}
                                aria-label={isOpen ? 'Collapse directory' : 'Expand directory'}
                            >
                                <ExpandMoreIcon
                                    sx={{
                                        transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                                        transition: 'transform 0.2s ease',
                                    }}
                                />
                            </IconButton>
                        )
                    }
                >
                    <ListItemIcon sx={{ minWidth: 32 }}>
                        <Icon fontSize="small" color={isDirectory ? 'primary' : 'action'} />
                    </ListItemIcon>
                    <ListItemText
                        primary={
                            <Stack direction="row" spacing={1} alignItems="center">
                                <Typography variant="body2" fontWeight={500}>
                                    {node.name}
                                </Typography>
                                {typeof bytes === 'number' && (
                                    <Typography variant="caption" color="text.secondary">
                                        ({formatBytes(bytes)})
                                    </Typography>
                                )}
                            </Stack>
                        }
                    />
                </ListItem>

                {isDirectory && (
                    <Collapse in={isOpen} timeout="auto" unmountOnExit>
                        <List disablePadding>
                            {node.children?.length ? (
                                node.children.map((child) => (
                                    <NodeItem key={child.id} node={child} level={level + 1} />
                                ))
                            ) : (
                                <ListItem sx={{ pl: 4 + level * 2 }}>
                                    <ListItemText
                                        primary={
                                            <Typography variant="caption" color="text.secondary">
                                                Empty
                                            </Typography>
                                        }
                                    />
                                </ListItem>
                            )}
                        </List>
                    </Collapse>
                )}
            </>
        );
    };

    const DirectoryHeader = () => (
        <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="center"
            mb={2}
        >
            <Typography variant="subtitle1" fontWeight={700}>
                {`All Neo4J Directories ${(!isLoading && directoryNodes?.length > 0)
                    ? `(${directoryNodes.length})`
                    : ''
                    }`}
            </Typography>
            <Stack direction="row" spacing={1} alignItems="center">
                <Typography variant="body2" fontWeight={500}>
                    Total Files:
                </Typography>
                <Typography variant="body2">{totalFiles}</Typography>
            </Stack>
        </Stack>
    );

    return (
        <Card variant="outlined" style={{ marginTop: '24px' }}>
            <CardContent>
                <DirectoryHeader />
                {isLoading && (
                    <Box
                        display="flex"
                        alignItems="center"
                        justifyContent="center"
                        py={4}
                    >
                        <CircularProgress size={24} />
                    </Box>
                )}

                {!isLoading && error && (
                    <Box py={2}>
                        <Typography variant="body2" color="error">
                            {error}
                        </Typography>
                    </Box>
                )}

                {!isLoading && !error && directoryNodes.length === 0 && (
                    <Box
                        textAlign="center"
                        py={6}
                        display="flex"
                        flexDirection="column"
                        alignItems="center"
                    >
                        <StorageIcon sx={{ fontSize: 48, opacity: 0.5, mb: 1.5 }} />
                        <Typography variant="body2" color="text.secondary">
                            No directory found in Neo4j
                        </Typography>
                        <Typography
                            variant="caption"
                            color="text.secondary"
                            sx={{ mt: 0.5 }}
                        >
                            Store any directory to Neo4j to be displayed here.
                        </Typography>
                    </Box>
                )}

                {!isLoading && !error && directoryNodes.length > 0 && (
                    <List disablePadding>
                        {directoryNodes.map((root) => {
                            const isOpen = !!open[root.id];
                            return (
                                <Box key={root.id}>
                                    <ListItem
                                        sx={{ pl: 1 }}
                                        secondaryAction={
                                            <IconButton
                                                edge="end"
                                                size="small"
                                                onClick={() => toggle(root.id)}
                                                aria-label={
                                                    isOpen ? 'Collapse root directory' : 'Expand root directory'
                                                }
                                            >
                                                <ExpandMoreIcon
                                                    sx={{
                                                        transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                                                        transition: 'transform 0.2s ease',
                                                    }}
                                                />
                                            </IconButton>
                                        }
                                    >
                                        <ListItemIcon sx={{ minWidth: 32 }}>
                                            <FolderOpenIcon fontSize="small" color={'primary'} />
                                        </ListItemIcon>
                                        <ListItemText
                                            primary={
                                                <Typography variant="body2" fontWeight={600}>
                                                    {root.name}
                                                </Typography>
                                            }
                                        />
                                    </ListItem>

                                    <Collapse in={isOpen} timeout="auto" unmountOnExit>
                                        <List disablePadding>
                                            {root.children?.length ? (
                                                root.children.map((child) => (
                                                    <NodeItem key={child.id} node={child} level={1} />
                                                ))
                                            ) : (
                                                <ListItem sx={{ pl: 4 }}>
                                                    <ListItemText
                                                        primary={
                                                            <Typography
                                                                variant="caption"
                                                                color="text.secondary"
                                                            >
                                                                Empty
                                                            </Typography>
                                                        }
                                                    />
                                                </ListItem>
                                            )}
                                        </List>
                                    </Collapse>
                                    <Divider />
                                </Box>
                            );
                        })}
                    </List>
                )}
            </CardContent>
        </Card>
    );
};

export default CollapsibleDirectoryList;
